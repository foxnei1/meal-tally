-- Only the authenticated, confirmed identity can pick its own household.
-- The browser never chooses a user ID, household ID, or role on creation.
create function meal_private.account(command jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  op text := command->>'action';
  address text;
  member meal_private.household_users%rowtype;
  invitation meal_private.household_invites%rowtype;
  target uuid;
  saved jsonb;
begin
  if actor is null or op is null or op not in ('status','create','decline','leave','delete_check') then
    return '{"status":"denied"}';
  end if;
  select lower(email) into address from auth.users
    where id=actor and email_confirmed_at is not null and not is_anonymous and deleted_at is null;
  if address is null then return '{"status":"denied"}'; end if;

  if op <> 'status' then
    perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  end if;
  select * into member from meal_private.household_users where auth_user_id=actor;
  if found then
    if op='status' then
      return jsonb_build_object('status','member','role',member.role,'profile',member.profile_id,
        'house',member.household_id,'hasPlan',exists(select from meal_private.households
          where id=member.household_id and generation>0));
    end if;
    if op='leave' and member.role='adult' and command->>'house'=member.household_id::text then
      delete from meal_private.household_users where auth_user_id=actor
        and household_id=member.household_id and role='adult';
      if found then return '{"status":"left"}'; end if;
    end if;
    if op='delete_check' and command->>'house'=member.household_id::text
      and command->>'scope'=member.role then
      if member.role='owner' and exists(select from meal_private.household_users
          where household_id=member.household_id and auth_user_id<>actor)
        then return '{"status":"shared"}'; end if;
      return '{"status":"ready"}';
    end if;
    return '{"status":"conflict"}';
  end if;

  select * into invitation from meal_private.household_invites
    where email=address and accepted_at is null and revoked_at is null and expires_at>now();
  if op='status' then
    if invitation.intended_user=actor then
      return meal_private.people('{"action":"status"}'::jsonb);
    end if;
    return '{"status":"unlinked"}';
  end if;
  if op='delete_check' and command->>'scope'='personal' then return '{"status":"ready"}'; end if;
  if op='decline' and invitation.intended_user=actor and command->>'id'=invitation.id::text then
    update meal_private.household_invites set revoked_at=clock_timestamp()
      where id=invitation.id and intended_user=actor and accepted_at is null and revoked_at is null;
    if found then return '{"status":"declined"}'; end if;
  end if;
  if op<>'create' or invitation.id is not null or command->'consent' is distinct from 'true'::jsonb then
    return '{"status":"conflict"}';
  end if;
  insert into meal_private.households default values returning id into target;
  insert into meal_private.household_users(household_id,auth_user_id,role)
    values (target,actor,'owner');
  saved := meal_private.commit_checked(target,0,command->'plan',null);
  if saved->>'status' is distinct from 'loaded' then
    raise exception 'Invalid initial household' using errcode='22023';
  end if;
  return jsonb_build_object('status','created','house',target);
exception when unique_violation or invalid_parameter_value then
  -- Roll back both inserts if another device won or the seed was invalid.
  return '{"status":"conflict"}';
end
$$;

create function public.meal_account(command jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select meal_private.account(command)
$$;
revoke all on function meal_private.account(jsonb),public.meal_account(jsonb) from public,anon,authenticated;
grant execute on function meal_private.account(jsonb),public.meal_account(jsonb) to authenticated;

-- Auth's hard delete cascades to the membership. Keep the cloud plan and
-- its archive in the same transaction, even if another adult just joined.
create function meal_private.cleanup_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A standalone membership revocation is not an Auth account deletion.
  if exists(select from auth.users where id=old.auth_user_id) then return old; end if;
  perform 1 from meal_private.households where id=old.household_id for update;
  if not found then return old; end if;
  if exists(select from meal_private.household_users where household_id=old.household_id) then
    raise exception 'Remove other members before deleting a household owner';
  end if;
  delete from meal_private.households where id=old.household_id;
  return old;
end
$$;
revoke all on function meal_private.cleanup_owner() from public,anon,authenticated;
create trigger cleanup_owner after delete on meal_private.household_users
for each row when (old.role='owner') execute function meal_private.cleanup_owner();
