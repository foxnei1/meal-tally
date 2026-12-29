-- Run with writes paused BEFORE upgrading a legacy database to profile erasure.
-- A profile letter alone is insufficient to infer a missing person's identity.
do $$
declare
  unresolved integer;
begin
  with links as (
    select household_id, profile_id, intended_user as actor
    from meal_private.household_invites where accepted_at is not null
    union
    select household_id, profile_id, auth_user_id
    from meal_private.household_users where role = 'adult'
  ), slots as (
    select household_id, profile_id, count(distinct actor) as actors, bool_or(actor is null) as unbound
    from links group by household_id, profile_id
  )
  select count(*) into unresolved
  from slots s left join meal_private.households h on h.id = s.household_id
  where s.unbound or s.actors <> 1 or s.profile_id is null
     or jsonb_typeof(h.document #> array['settings','home','profiles',s.profile_id]) is distinct from 'object'
     or exists (select from meal_private.household_users m where m.household_id = s.household_id
          and m.profile_id = s.profile_id and m.role = 'owner');
  if unresolved > 0 then
    raise exception 'Cannot upgrade profile erasure. % legacy profile(s) missing or ambiguous.', unresolved
      using hint = 'Pause the upgrade and verify accepted invitations and membership history with support. Do not guess a profile or discard its history.';
  end if;
end
$$;
