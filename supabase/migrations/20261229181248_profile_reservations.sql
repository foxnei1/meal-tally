-- Migration nine may have run before the separate preflight existed. Check both
-- the original links and the retained history. Repeated joins by one person
-- count once, while an unbound acceptance must never disappear in the backfill.
do $$
declare
  unresolved integer;
begin
  with links as (
    select household_id as house, profile_id as profile, intended_user as actor, false as assigned
    from meal_private.household_invites where accepted_at is not null
    union all
    select household_id, profile_id, auth_user_id, false
    from meal_private.household_users where role = 'adult'
    union all
    select house, profile, actor, true from meal_private.profile_assignments
  ), slots as (
    select house, profile, count(distinct actor) as actors, bool_or(actor is null) as unbound,
      bool_or(assigned) as assigned
    from links group by house, profile
  )
  select count(*) into unresolved
  from slots s left join meal_private.households h on h.id = s.house
  where s.unbound or s.actors <> 1 or not s.assigned or s.profile is null
     or nullif(h.document #>> array['settings','home','profiles',s.profile,'personKey'], '') is null
     or exists (select from meal_private.household_users m where m.household_id = s.house
          and m.profile_id = s.profile and m.role = 'owner');
  if unresolved > 0 then
    raise exception 'Incomplete profile erasure backfill. % slot(s) ambiguous, unbound, unassigned or missing a personKey.', unresolved
      using hint = 'Keep writes paused. Verify accepted invitations, assignments and current profiles with support before retrying.';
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

-- people() converts all unique violations into plain conflicts. Use a distinct
-- SQLSTATE at the point that actually refuses a replacement, before delivery.
-- Keep the household lock and same-person return rule from migration nine.
create or replace function meal_private.check_departures()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from meal_private.households where id = new.household_id for update;
  if exists (select from meal_private.profile_assignments a join auth.users u on u.id = a.actor
      where a.house = new.household_id and a.profile = new.profile_id and lower(u.email) = new.email)
    and not exists (select from meal_private.profile_assignments a join auth.users u on u.id = a.actor
      where a.house = new.household_id and a.profile = new.profile_id and lower(u.email) is distinct from new.email)
    then return new; end if;
  if exists (select from meal_private.profile_assignments a join auth.users u on u.id = a.actor
      where a.house = new.household_id
        and (a.profile <> new.profile_id or lower(u.email) is distinct from new.email)
        and not exists (select from meal_private.household_users m where m.household_id = a.house
          and m.profile_id = a.profile and m.auth_user_id = a.actor)) then
    raise sqlstate 'MT001' using message = 'Review departed member first';
  end if;
  return new;
end
$$;

-- Keep the original conflict status for build 3. Only the roster includes
-- profile IDs. An unrelated duplicate or address conflict needs no reason.
create or replace function public.meal_people(command jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  result jsonb;
  departed text[];
begin
  result := meal_private.people(command);
  if result->>'status' = 'roster' then
    departed := meal_private.departed_profiles();
    if cardinality(departed) > 0 then
      result := result || jsonb_build_object('departed', departed);
    end if;
  end if;
  return result;
exception when sqlstate 'MT001' then
  return '{"status":"conflict","reason":"departed"}';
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
