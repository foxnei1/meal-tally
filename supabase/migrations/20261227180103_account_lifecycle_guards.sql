-- The Worker checks the displayed account before asking Auth to delete it.
-- A second session can change membership during that network round trip.
-- Keep one short-lived confirmation per identity and compare it again inside
-- the Auth delete, before any cascades (including cleanup_owner) can run.
create table meal_private.delete_confirmations (
  actor uuid primary key references auth.users(id) on delete cascade,
  address text not null,
  scope text not null check (scope in ('personal','adult','owner')),
  house uuid,
  expires_at timestamptz not null,
  check ((scope='personal') = (house is null))
);
alter table meal_private.delete_confirmations enable row level security;
revoke all on meal_private.delete_confirmations from public, anon, authenticated, service_role;

create function meal_private.check_delete_confirmation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  expected meal_private.delete_confirmations%rowtype;
  current_member meal_private.household_users%rowtype;
begin
  select * into expected from meal_private.delete_confirmations where actor=old.id for update;
  -- Ordinary Auth maintenance without an app deletion request keeps the
  -- existing shared-owner protection in cleanup_owner.
  if not found then return old; end if;
  select * into current_member from meal_private.household_users
    where auth_user_id=old.id for update;
  if expected.expires_at <= clock_timestamp()
    or old.email_confirmed_at is null or old.deleted_at is not null or old.is_anonymous
    or lower(old.email) is distinct from expected.address
    or coalesce(current_member.role,'personal') is distinct from expected.scope
    or current_member.household_id is distinct from expected.house then
    raise exception 'Account changed or deletion confirmation expired. Confirm again.';
  end if;
  return old;
end
$$;
revoke all on function meal_private.check_delete_confirmation() from public, anon, authenticated, service_role;
create trigger meal_check_delete_confirmation before delete on auth.users
for each row execute function meal_private.check_delete_confirmation();

create or replace function meal_private.account(command jsonb)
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
  if op='delete_check' then
    if command->>'scope' is distinct from coalesce(member.role,'personal')
      or command->>'house' is distinct from member.household_id::text
      or (command ? 'email' and command->>'email' is distinct from address) then
      return '{"status":"conflict"}';
    end if;
    if member.role='owner' and exists(select from meal_private.household_users u
        where u.household_id=member.household_id and u.auth_user_id<>actor)
      then return '{"status":"shared"}'; end if;
    -- An overlapping request must not rebind an in-flight confirmation to
    -- another household. A retry for the same scope is safe.
    insert into meal_private.delete_confirmations as prior (actor,address,scope,house,expires_at)
      values(actor,address,coalesce(member.role,'personal'),member.household_id,
        clock_timestamp()+interval '2 minutes')
    on conflict on constraint delete_confirmations_pkey do update set
      address=excluded.address, scope=excluded.scope, house=excluded.house, expires_at=excluded.expires_at
    where prior.expires_at <= clock_timestamp() or
      (prior.address=excluded.address and prior.scope=excluded.scope
        and prior.house is not distinct from excluded.house);
    if not found then return '{"status":"conflict"}'; end if;
    return '{"status":"ready"}';
  end if;
  if member.auth_user_id is not null then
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
    return '{"status":"conflict"}';
  end if;

  -- The mail bridge may have stopped after reservation but before binding.
  -- Only the confirmed address can claim an unbound invitation for review.
  -- Joining still requires consent and the Worker's proof in meal_people.
  if op='status' then
    update meal_private.household_invites set intended_user=actor
      where email=address and intended_user is null and accepted_at is null
        and revoked_at is null and expires_at>clock_timestamp();
  end if;
  select * into invitation from meal_private.household_invites
    where email=address and (intended_user is null or intended_user=actor)
      and accepted_at is null and revoked_at is null and expires_at>clock_timestamp();
  if op='status' then
    if invitation.intended_user=actor then
      return meal_private.people('{"action":"status"}'::jsonb);
    end if;
    return '{"status":"unlinked"}';
  end if;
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
  return '{"status":"conflict"}';
end
$$;
