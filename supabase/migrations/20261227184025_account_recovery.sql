-- Creating a private household and inviting its owner can run in separate
-- sessions. The original checks in account() and people() can both pass.
-- Serialize the final inserts on the verified address and recheck after the
-- lock is acquired. Both callers translate unique_violation into a conflict
-- and roll back the entire operation, including a newly created household.
create function meal_private.reserve_household_address()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  address text;
begin
  if tg_table_name = 'household_invites' then
    address := new.email;
  else
    select lower(email) into address from auth.users where id = new.auth_user_id;
  end if;
  if address is null then return new; end if;

  perform pg_advisory_xact_lock(hashtextextended(address, 1));
  if tg_table_name = 'household_invites' then
    if exists(select from auth.users u join meal_private.household_users m on m.auth_user_id = u.id
        where lower(u.email) = address) then
      raise unique_violation using message = 'This address already belongs to a household';
    end if;
  elsif exists(select from meal_private.household_invites
      where email = address and (intended_user is null or intended_user = new.auth_user_id)
        and accepted_at is null and revoked_at is null and expires_at > clock_timestamp()) then
    raise unique_violation using message = 'Review the pending invitation first';
  end if;
  return new;
end
$$;
revoke all on function meal_private.reserve_household_address() from public, anon, authenticated, service_role;

create trigger reserve_invited_address before insert on meal_private.household_invites
for each row execute function meal_private.reserve_household_address();
create trigger reserve_owner_address before insert on meal_private.household_users
for each row when (new.role = 'owner') execute function meal_private.reserve_household_address();

-- Release profiles stranded by an earlier race. Never touch accepted invites.
update meal_private.household_invites i set revoked_at = clock_timestamp()
where i.revoked_at is null and i.accepted_at is null and exists (
  select from auth.users u join meal_private.household_users m on m.auth_user_id = u.id
  where lower(u.email) = i.email and (i.intended_user is null or i.intended_user = u.id)
);

-- A timed-out bridge call may still reach Auth. Never make an expired
-- confirmation silently authorize that delayed request. A database operator
-- can explicitly retire the abandoned request before a maintenance delete.
create function meal_private.cancel_expired_deletion(target uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  delete from meal_private.delete_confirmations
    where actor = target and expires_at <= clock_timestamp();
  return found;
end
$$;
revoke all on function meal_private.cancel_expired_deletion(uuid) from public, anon, authenticated, service_role;

-- Original 4E databases also return "ready", even though nothing there
-- rechecks the household when Auth deletes the user. Tell the Worker whether
-- this database has the transaction-time guard before it contacts Auth.
create or replace function public.meal_account(command jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select meal_private.account(command) ||
    case when command->>'action' = 'delete_check' then
      jsonb_build_object('guarded', exists (
        select from pg_catalog.pg_trigger
        where tgrelid = 'auth.users'::regclass
          and tgfoid = 'meal_private.check_delete_confirmation()'::regprocedure
          and tgenabled in ('O','A')
      ))
    else '{}'::jsonb end
$$;
