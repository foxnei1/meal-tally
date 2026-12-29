-- A profile label is not a person. Retain the Auth identity and assignment
-- interval after departure, until the household or the person is erased.
create table meal_private.profile_assignments (
  id uuid primary key default gen_random_uuid(),
  house uuid not null references meal_private.households(id) on delete cascade,
  actor uuid not null references auth.users(id) on delete cascade,
  profile text not null,
  assigned_at timestamptz not null default clock_timestamp(),
  first_generation integer,
  ended_at timestamptz,
  last_generation integer
);
alter table meal_private.profile_assignments enable row level security;
revoke all on meal_private.profile_assignments from public, anon, authenticated, service_role;
create index assignments_actor on meal_private.profile_assignments(actor);
create index assignments_profile on meal_private.profile_assignments(house,profile);

-- A legacy invitation has no end date. Treat all but the latest matching
-- membership as historical. Multiple actors for one slot require review.
insert into meal_private.profile_assignments(house,actor,profile,assigned_at,ended_at)
select household_id,intended_user,profile_id,accepted_at,clock_timestamp()
from meal_private.household_invites where accepted_at is not null and intended_user is not null;
insert into meal_private.profile_assignments(house,actor,profile)
select household_id,auth_user_id,profile_id from meal_private.household_users
where role='adult' and profile_id is not null;

-- Mark the profile itself, not a replaceable A/B slot. The UUID contains
-- no account or household identifier. A restore cannot exchange two people
-- or bind a copy of the same journal to an additional profile.
create function meal_private.mark_profile(target uuid, person text)
returns void language plpgsql security invoker set search_path='' as $$
declare
  doc jsonb;
  marker jsonb := to_jsonb(gen_random_uuid());
begin
  select document into doc from meal_private.households where id=target for update;
  if doc #> array['settings','home','profiles',person] is null
    or doc #> array['settings','home','profiles',person,'personKey'] is not null then return; end if;
  doc := jsonb_set(doc,array['settings','home','profiles',person,'personKey'],marker);
  if doc#>'{draft,home,profiles}' ? person then
    doc := jsonb_set(doc,array['draft','home','profiles',person,'personKey'],marker);
  end if;
  update meal_private.households set document=doc,generation=generation+1,
    plan_changed=generation+1,saved_at=clock_timestamp(),item_changes='{}' where id=target;
end
$$;
revoke all on function meal_private.mark_profile(uuid,text) from public,anon,authenticated,service_role;
select meal_private.mark_profile(house,profile)
  from (select distinct house,profile from meal_private.profile_assignments) p;

create function meal_private.track_assignment()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  ver integer;
begin
  if tg_op='DELETE' then
    select generation into ver from meal_private.households where id=old.household_id for update;
    update meal_private.profile_assignments set ended_at=clock_timestamp(),last_generation=ver
      where house=old.household_id and actor=old.auth_user_id and ended_at is null;
    return old;
  end if;
  if new.profile_id is null then return new; end if;
  select generation into ver from meal_private.households where id=new.household_id for update;
  if exists(select from meal_private.profile_assignments a where a.house=new.household_id
      and a.profile=new.profile_id and a.actor<>new.auth_user_id) then
    raise unique_violation using message='Profile already assigned';
  end if;
  if new.role='adult' then
    if not exists(select from meal_private.profile_assignments a where a.house=new.household_id
        and a.profile=new.profile_id and a.actor=new.auth_user_id)
      and exists(select from meal_private.profile_assignments a where a.house=new.household_id
      and a.actor<>new.auth_user_id and not exists(select from meal_private.household_users m
        where m.household_id=a.house and m.auth_user_id=a.actor and m.profile_id=a.profile)) then
      raise unique_violation using message='Review departed member first';
    end if;
    perform meal_private.mark_profile(new.household_id,new.profile_id);
    insert into meal_private.profile_assignments(house,actor,profile,first_generation)
      values(new.household_id,new.auth_user_id,new.profile_id,ver);
  end if;
  return new;
end
$$;
revoke all on function meal_private.track_assignment() from public,anon,authenticated,service_role;
create trigger track_assignment before insert or update of profile_id on meal_private.household_users
for each row execute function meal_private.track_assignment();
create trigger end_assignment after delete on meal_private.household_users
for each row when (old.role='adult') execute function meal_private.track_assignment();

-- An invitation to a different slot still exposes the entire household.
-- Allow the same verified adult to rejoin their own reserved profile.
create function meal_private.check_departures()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform 1 from meal_private.households where id=new.household_id for update;
  if exists(select from meal_private.profile_assignments a join auth.users u on u.id=a.actor
      where a.house=new.household_id and a.profile=new.profile_id and lower(u.email)=new.email)
    and not exists(select from meal_private.profile_assignments a join auth.users u on u.id=a.actor
      where a.house=new.household_id and a.profile=new.profile_id and lower(u.email) is distinct from new.email)
    then return new; end if;
  if exists(select from meal_private.profile_assignments a join auth.users u on u.id=a.actor
      where a.house=new.household_id
        and (a.profile<>new.profile_id or lower(u.email) is distinct from new.email)
        and not exists(select from meal_private.household_users m where m.household_id=a.house
          and m.profile_id=a.profile and m.auth_user_id=a.actor)) then
    raise unique_violation using message='Review departed member first';
  end if;
  return new;
end
$$;
revoke all on function meal_private.check_departures() from public,anon,authenticated,service_role;
create trigger check_departures before insert on meal_private.household_invites
for each row execute function meal_private.check_departures();

-- Bound addresses already cascade from Auth. Retire abandoned, unbound
-- reservations on subsequent invitation activity even without an account.
create index invitation_retirement on meal_private.household_invites(expires_at)
  where intended_user is null and accepted_at is null;
create function meal_private.prune_invitations()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from meal_private.household_invites where intended_user is null and accepted_at is null
    and expires_at < clock_timestamp()-interval '7 days';
  return null;
end
$$;
revoke all on function meal_private.prune_invitations() from public,anon,authenticated,service_role;
create trigger retire_unbound after insert on meal_private.household_invites
for each statement execute function meal_private.prune_invitations();

-- Never estimate historical amounts in SQL. Erase the old totals and leave
-- only surviving plates and check flags. The Worker rebuilds exact amounts
-- with the same rational arithmetic as the historical validator.
create function meal_private.redact_week(w jsonb, person text)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare
  kept jsonb := (w->'people') - person;
  result jsonb;
  meals jsonb;
begin
  if not (w->'people' ? person) then return w; end if;
  if kept='{}'::jsonb then return null; end if;
  select coalesce(jsonb_agg(m.value),'[]') into meals
    from jsonb_each(kept) p, jsonb_array_elements(p.value->'days') d,
      jsonb_array_elements(d.value->'meals') m;
  result := (w - 'editions') || jsonb_build_object(
    'people',kept,'erased',true,
    'bags',coalesce((select jsonb_agg((b - 'raw') || jsonb_build_object('portions',(b->'portions')-person))
      from jsonb_array_elements(w->'bags') b where (b->'portions')-person <> '{}'::jsonb),'[]'),
    'list',coalesce((select jsonb_object_agg(k,jsonb_build_object('checked',v->'checked'))
      from jsonb_each(w->'list') kv(k,v) where exists(
        select from jsonb_array_elements(meals) m where m->'quantities' ? k)),'{}'));
  if w ? 'editions' then
    result := result || jsonb_build_object('editions',coalesce((
      select jsonb_object_agg(k,v) from jsonb_each(w->'editions') kv(k,v)
        where exists(select from jsonb_array_elements(meals) m where m->>'recipe'=k)),'{}'));
  end if;
  return result;
end
$$;
revoke all on function meal_private.redact_week(jsonb,text) from public,anon,authenticated,service_role;


create function meal_private.redact_plan(doc jsonb, person text)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare
  s jsonb := doc->'settings';
  profiles jsonb := (s#>'{home,profiles}') - person;
  replacement text;
  section text;
  rows jsonb;
begin
  -- An unlinked owner could have assigned the only profile to an invitee.
  -- In that case create one fresh, explicitly labelled example, never a
  -- copy of the deleted person's body measurements or targets.
  if profiles='{}'::jsonb then
    replacement := 'adult-' || replace(gen_random_uuid()::text,'-','');
    profiles := jsonb_build_object(replacement,jsonb_build_object(
      'name','Example '||right(replacement,12),'source','known','units','us','equation','male',
      'age','','weight','','height','','activity','1.375','maintenance','2900','goal','manual_average',
      'average','2200','rate','','target','','adjustments','{}'::jsonb,'proteinMode','grams',
      'protein','126','goalWeight','','factor','','fiber','25','exclude','[]'::jsonb,
      'routine','{"daily_18_6":false,"window_start":"12:00","fast":null,"feast":6,"refeed":null,"lastFast":1,"lastFeast":6}'::jsonb));
  end if;
  s := jsonb_set(s,'{home,profiles}',profiles);
  if s#>>'{home,lead}'=person then
    select k into replacement from jsonb_object_keys(profiles) k order by k limit 1;
    s := jsonb_set(s,'{home,lead}',to_jsonb(replacement));
  end if;
  if s ? 'swaps' then
    s := jsonb_set(s,'{swaps}',coalesce((select jsonb_agg(r) from jsonb_array_elements(s->'swaps') r
      where r->>'source'<>person),'[]'));
  end if;
  foreach section in array array['exceptions','ratings','generated'] loop
    rows := case when section='ratings' then s#>'{library,ratings}' else s->section end;
    if rows is null then continue; end if;
    select coalesce(jsonb_object_agg(k,case when section='generated'
      then (v #- array['rows',person]) #- array['extra',person] else v-person end),'{}')
      into rows from jsonb_each(rows) items(k,v)
      where section='generated' or v-person<>'{}'::jsonb;
    s := jsonb_set(s,case when section='ratings' then array['library','ratings'] else array[section] end,rows);
  end loop;
  -- Checkmarks record the former household's quantities. Ask the remaining
  -- diners to recheck purchases against their newly sized plan.
  doc := doc #- array['journals',person];
  if doc#>'{draft,home,profiles}' ? person then
    if (doc#>'{draft,home,profiles}')-person='{}'::jsonb then
      doc := doc-'draft';
    else
      doc := doc #- array['draft','home','profiles',person];
      if doc#>>'{draft,home,lead}'=person then
        select k into replacement from jsonb_object_keys(doc#>'{draft,home,profiles}') k order by k limit 1;
        doc := jsonb_set(doc,'{draft,home,lead}',to_jsonb(replacement));
      end if;
      if doc#>'{draft,generated}' is not null then
        select coalesce(jsonb_object_agg(k,(v #- array['rows',person]) #- array['extra',person]),'{}')
          into rows from jsonb_each(doc#>'{draft,generated}') items(k,v);
        doc := jsonb_set(doc,'{draft,generated}',rows);
      end if;
    end if;
  end if;
  return (doc-'history') || jsonb_build_object('settings',s,'shopping','{}'::jsonb,
    'revision',(doc->>'revision')::bigint+1,'erasure',gen_random_uuid());
end
$$;
revoke all on function meal_private.redact_plan(jsonb,text) from public,anon,authenticated,service_role;

create function meal_private.erase_person()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  p record;
begin
  -- Serialize with member saves before locking households. Old sessions
  -- cannot publish a stale plan after this transaction commits.
  perform 1 from meal_private.household_users where auth_user_id=old.id for update;
  for p in select distinct house,profile from meal_private.profile_assignments
      where actor=old.id order by house,profile loop
    perform 1 from meal_private.households where id=p.house for update;
    if not found then continue; end if;
    if exists(select from meal_private.profile_assignments where house=p.house and profile=p.profile
          and actor<>old.id)
      or exists(select from meal_private.household_users where household_id=p.house
          and profile_id=p.profile and auth_user_id<>old.id) then
      raise exception 'Shared profile history needs verified support review before erasure';
    end if;
    delete from meal_private.household_invites where household_id=p.house and profile_id=p.profile;
    delete from meal_private.weekly_plans where household_id=p.house and snapshot->'people' ? p.profile
      and (snapshot->'people')-p.profile='{}'::jsonb;
    update meal_private.weekly_plans set snapshot=meal_private.redact_week(snapshot,p.profile)
      where household_id=p.house and snapshot->'people' ? p.profile;
    update meal_private.households set document=meal_private.redact_plan(document,p.profile),
      generation=generation+1,plan_changed=generation+1,item_changes='{}',saved_at=clock_timestamp()
      where id=p.house and document is not null;
  end loop;
  update meal_private.weekly_plans set author=null where author=old.id;
  if old.email_confirmed_at is not null and old.email is not null and not old.is_anonymous then
    perform pg_advisory_xact_lock(hashtextextended(lower(old.email),1));
    delete from meal_private.household_invites
      where intended_user is null and email=lower(old.email);
  end if;
  return old;
end
$$;
revoke all on function meal_private.erase_person() from public,anon,authenticated,service_role;
create trigger meal_erase_person before delete on auth.users
for each row execute function meal_private.erase_person();

-- Keep the existing membership, revision, catalog and edit-section checks.
-- An opaque household marker rotates only on erasure. A restored backup must
-- carry the current marker even if it was remapped to entirely new IDs.
alter function meal_private.save_house(uuid,integer,jsonb,jsonb,boolean) rename to save_before_erasure;
revoke all on function meal_private.save_before_erasure(uuid,integer,jsonb,jsonb,boolean)
  from public,anon,authenticated,service_role;
create function meal_private.save_house(target uuid,expected integer,incoming jsonb,item jsonb,editing boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  prior jsonb;
begin
  if item is null then
    perform 1 from meal_private.household_users where household_id=target and auth_user_id=auth.uid()
      and (role='owner' or editing is true) for share;
    if not found then return '{"status":"denied"}'; end if;
    select document into prior from meal_private.households where id=target and generation=expected for update;
    if not found then return '{"status":"conflict"}'; end if;
    if prior->'erasure' is not null and prior->'erasure' is distinct from incoming->'erasure'
      then return '{"status":"conflict"}'; end if;
    if exists(select from meal_private.profile_assignments a where a.house=target and (
        prior #> array['settings','home','profiles',a.profile,'personKey'] is null
        or prior #> array['settings','home','profiles',a.profile,'personKey'] is distinct from
          incoming #> array['settings','home','profiles',a.profile,'personKey']
        or (incoming#>'{draft,home,profiles}' ? a.profile and
          prior #> array['settings','home','profiles',a.profile,'personKey'] is distinct from
          incoming #> array['draft','home','profiles',a.profile,'personKey'])
        or exists(select from jsonb_each(incoming#>'{settings,home,profiles}') p
          where p.key<>a.profile and p.value->'personKey'=prior #> array['settings','home','profiles',a.profile,'personKey'])
        or exists(select from jsonb_each(incoming#>'{draft,home,profiles}') p
          where p.key<>a.profile and p.value->'personKey'=prior #> array['settings','home','profiles',a.profile,'personKey'])))
      then return '{"status":"linked"}'; end if;
  end if;
  return meal_private.save_before_erasure(target,expected,incoming,item,editing);
end
$$;
revoke all on function meal_private.save_house(uuid,integer,jsonb,jsonb,boolean) from public,anon,service_role;
grant execute on function meal_private.save_house(uuid,integer,jsonb,jsonb,boolean) to authenticated;

-- Do not let a restore remap a departed profile before its owner returns
-- or requests erasure.
alter function meal_private.publish_weeks(uuid,integer,jsonb,jsonb,boolean) rename to publish_before_erasure;
revoke all on function meal_private.publish_before_erasure(uuid,integer,jsonb,jsonb,boolean)
  from public,anon,authenticated,service_role;
create function meal_private.publish_weeks(target uuid,expected integer,incoming jsonb,weeks jsonb,restoring boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if restoring then
    perform 1 from meal_private.household_users where household_id=target
      and auth_user_id=auth.uid() and role='owner' for share;
    if not found then return '{"status":"denied"}'; end if;
    perform 1 from meal_private.households where id=target for update;
    if exists(select from meal_private.profile_assignments a where a.house=target and not exists(
        select from meal_private.household_users m where m.household_id=a.house and m.auth_user_id=a.actor
          and m.profile_id=a.profile)) then return '{"status":"linked"}'; end if;
  end if;
  return meal_private.publish_before_erasure(target,expected,incoming,weeks,restoring);
end
$$;
revoke all on function meal_private.publish_weeks(uuid,integer,jsonb,jsonb,boolean) from public,anon,service_role;
grant execute on function meal_private.publish_weeks(uuid,integer,jsonb,jsonb,boolean) to authenticated;

-- Fail closed on a partial rollout. Older Workers understand guarded, while
-- new ones also require erasureReady to distinguish the preceding migration.
create or replace function public.meal_account(command jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  with readiness as (
    select
      exists(select from pg_catalog.pg_trigger where tgrelid='auth.users'::regclass
        and tgfoid='meal_private.check_delete_confirmation()'::regprocedure and tgenabled in ('O','A'))
      and exists(select from pg_catalog.pg_trigger where tgrelid='auth.users'::regclass
        and tgfoid='meal_private.erase_person()'::regprocedure and tgenabled in ('O','A'))
      and exists(select from pg_catalog.pg_trigger where tgrelid='meal_private.household_users'::regclass
        and tgname='track_assignment' and tgenabled in ('O','A')) as ready
  )
  select meal_private.account(command) ||
    case when command->>'action'='delete_check' then
      jsonb_build_object('guarded',ready,'erasureReady',ready)
    else '{}'::jsonb end from readiness
$$;
