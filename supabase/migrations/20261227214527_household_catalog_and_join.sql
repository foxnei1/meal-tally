-- Take the address lock before accepting an invite. Otherwise a competing
-- INSERT could hold the lock while waiting for the pending_address index
-- entry to disappear, and the joining adult would wait on that same lock.
create trigger reserve_join_address before update of accepted_at on meal_private.household_invites
for each row when (old.accepted_at is null and new.accepted_at is not null)
execute function meal_private.reserve_household_address();

drop trigger reserve_owner_address on meal_private.household_users;
create trigger reserve_member_address before insert on meal_private.household_users
for each row execute function meal_private.reserve_household_address();

-- Free profiles stranded by a join racing an invite on the previous build.
update meal_private.household_invites i set revoked_at = clock_timestamp()
where i.revoked_at is null and i.accepted_at is null and exists (
  select from auth.users u join meal_private.household_users m on m.auth_user_id = u.id
  where lower(u.email) = i.email and (i.intended_user is null or i.intended_user = u.id)
);

-- Keep catalog in every section comparison. Normalize only the comparison
-- copy for the reviewed m1a.1 -> m1a.2 pair in domain/catalog/compatibility.ts.
-- No stored document or historical week is rewritten by the migration.
create or replace function meal_private.save_house(target uuid, expected integer, incoming jsonb, item jsonb, editing boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member_role text;
  previous jsonb;
  ver integer;
begin
  select role into member_role from meal_private.household_users
    where household_id=target and auth_user_id=auth.uid() for share;
  if not found then return '{"status":"denied"}'; end if;
  if item is null then
    if member_role<>'owner' and editing is not true then return '{"status":"denied"}'; end if;
    select generation,document into ver,previous from meal_private.households where id=target for update;
    if ver is distinct from expected then return '{"status":"conflict"}'; end if;
    if member_role='adult' then
      if previous->>'catalog' = '5b24a7372e00cf55b7b92a85724c42e1a334dc12a56d67ce28b4300243f378ec'
        and incoming->>'catalog' = 'b43109d72352f26ceef0f696d930aee9ac0759dc80b3577919e317ced01ea864' then
        previous := jsonb_set(previous, '{catalog}', incoming->'catalog');
      end if;
      if previous is null or (incoming->>'revision')::bigint is distinct from (previous->>'revision')::bigint+1
        or (
          (incoming - '{revision,pricing,shopping}'::text[]) = (previous - '{revision,pricing,shopping}'::text[])
          or (incoming - '{revision,journals}'::text[]) = (previous - '{revision,journals}'::text[])
          or ((incoming - '{revision,settings,configured,draft,shopping}'::text[])
              = (previous - '{revision,settings,configured,draft,shopping}'::text[])
              and (incoming->'configured'='true'::jsonb or incoming->'configured'=previous->'configured'))
        ) is not true then return '{"status":"denied"}'; end if;
    end if;
    if exists(
      select 1 from (
        select profile_id from meal_private.household_users where household_id=target and profile_id is not null
        union all
        select profile_id from meal_private.household_invites where household_id=target
          and revoked_at is null and accepted_at is null and expires_at>now()
      ) reserved where not coalesce((incoming #> '{settings,home,profiles}') ? profile_id,false)
    ) then return '{"status":"linked"}'; end if;
  end if;
  return meal_private.commit_checked(target,expected,incoming,item);
end
$$;
