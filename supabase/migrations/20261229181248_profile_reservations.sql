-- An upgrade from a legacy installation must also pass profile_erasure_preflight.sql
-- before migration 20261229054622. Catch incomplete backfills on existing installs.
do $$
declare
  unresolved integer;
begin
  select count(*) into unresolved from (
    select distinct house, profile from meal_private.profile_assignments
  ) a left join meal_private.households h on h.id = a.house
  where nullif(h.document #>> array['settings','home','profiles',a.profile,'personKey'], '') is null;
  if unresolved > 0 then
    raise exception 'Incomplete profile erasure backfill. % assigned profile(s) missing a personKey.', unresolved
      using hint = 'Keep writes paused. Reconcile accepted invitations and missing profiles with verified support before retrying.';
  end if;
end
$$;

-- Only the current owner can see reservations, with no former account IDs or addresses.
-- A rejoin can leave historical assignment rows for a currently active member.
create function meal_private.departed_profiles()
returns text[] language sql stable security definer set search_path = '' as $$
  select array(
    select distinct a.profile
    from meal_private.household_users owner
    join meal_private.profile_assignments a on a.house = owner.household_id
    where owner.auth_user_id = auth.uid() and owner.role = 'owner'
      and not exists (
        select from meal_private.household_users m where m.household_id = a.house
          and m.auth_user_id = a.actor and m.profile_id = a.profile
      )
    order by a.profile
  )
$$;
revoke all on function meal_private.departed_profiles() from public, anon, authenticated, service_role;
grant execute on function meal_private.departed_profiles() to authenticated;

-- Preserve the old response statuses during a rolling client update.
create or replace function public.meal_people(command jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  result jsonb := meal_private.people(command);
  departed text[];
begin
  if result->>'status' = 'roster'
    or (result->>'status' = 'conflict' and command->>'action' = 'invite') then
    departed := meal_private.departed_profiles();
    if cardinality(departed) > 0 then
      result := result || jsonb_build_object('departed', departed);
    end if;
  end if;
  return result;
end
$$;

-- A departure may have committed since the owner previewed the backup.
create or replace function meal_private.publish_weeks(target uuid,expected integer,incoming jsonb,weeks jsonb,restoring boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if restoring then
    perform 1 from meal_private.household_users where household_id = target
      and auth_user_id = auth.uid() and role = 'owner' for share;
    if not found then return '{"status":"denied"}'; end if;
    perform 1 from meal_private.households where id = target for update;
    if cardinality(meal_private.departed_profiles()) > 0 then
      return '{"status":"linked","reason":"departed"}';
    end if;
  end if;
  return meal_private.publish_before_erasure(target,expected,incoming,weeks,restoring);
end
$$;
