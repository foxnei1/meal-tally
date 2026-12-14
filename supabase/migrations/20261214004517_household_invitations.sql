-- Keep account access out of the plan, exports, drafts and profile switcher.
alter table meal_private.household_users add column profile_id text;
create unique index household_profile on meal_private.household_users(household_id,profile_id)
  where profile_id is not null;

create table meal_private.household_invites (
  id uuid primary key,
  household_id uuid not null references meal_private.households on delete cascade,
  created_by uuid not null references auth.users on delete cascade,
  email text not null check (email=lower(trim(email)) and length(email) <= 254),
  intended_user uuid references auth.users on delete cascade,
  profile_id text not null,
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at timestamptz,
  check (accepted_at is null or revoked_at is null)
);
alter table meal_private.household_invites enable row level security;
revoke all on meal_private.household_invites from public, anon, authenticated;
create index invite_creator on meal_private.household_invites(created_by);
create index invite_user on meal_private.household_invites(intended_user);
create index invite_house on meal_private.household_invites(household_id);
create unique index pending_address on meal_private.household_invites(email)
  where revoked_at is null and accepted_at is null;
create unique index pending_profile on meal_private.household_invites(household_id,profile_id)
  where revoked_at is null and accepted_at is null;

-- The bridge can only resolve eligible addresses or bind a pending invitation
-- to an Auth ID with the same address. It never grants household membership.
grant usage on schema meal_private to service_role;
create function meal_private.delivery(address text, invitation uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
  i meal_private.household_invites%rowtype;
begin
  select id into recipient from auth.users
    where lower(email)=address and deleted_at is null and not is_anonymous;
  if invitation is null then
    if exists(select from meal_private.household_users where auth_user_id=recipient and role='adult')
      or exists(select from meal_private.household_invites where intended_user=recipient and email=address
        and expires_at>now() and accepted_at is null and revoked_at is null)
      then return jsonb_build_object('status','eligible','id',recipient); end if;
    return '{"status":"denied"}';
  end if;
  select * into i from meal_private.household_invites where id=invitation and email=address
    and expires_at>now() and revoked_at is null and accepted_at is null for update;
  if not found or (i.intended_user is not null and i.intended_user is distinct from recipient)
     or exists(select from meal_private.household_users where auth_user_id=recipient)
    then return '{"status":"denied"}'; end if;
  if recipient is null then return '{"status":"provision"}'; end if;
  update meal_private.household_invites set intended_user=recipient where id=invitation;
  return jsonb_build_object('status','eligible','id',recipient);
end
$$;
create function public.meal_delivery(address text, invitation uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select meal_private.delivery(address,invitation)
$$;
revoke all on function meal_private.delivery(text,uuid), public.meal_delivery(text,uuid)
  from public,anon,authenticated;
grant execute on function meal_private.delivery(text,uuid), public.meal_delivery(text,uuid)
  to service_role;

create function meal_private.people(command jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  op text := command->>'action';
  person text := command->>'profile';
  address text := lower(trim(command->>'email'));
  target uuid := (command->>'id')::uuid;
  me meal_private.household_users%rowtype;
  i meal_private.household_invites%rowtype;
  h meal_private.households%rowtype;
  owner_email text;
  invited_email text;
begin
  if actor is null then return '{"status":"denied"}'; end if;
  select * into me from meal_private.household_users where auth_user_id=actor;
  if not found then
    if op not in ('status','join') then return '{"status":"denied"}'; end if;
    select lower(email) into invited_email from auth.users
      where id=actor and email_confirmed_at is not null and deleted_at is null and not is_anonymous;
    select * into i from meal_private.household_invites where intended_user=actor
      and email=invited_email and expires_at>now() and accepted_at is null and revoked_at is null;
    if not found then return '{"status":"denied"}'; end if;
    select email into owner_email from auth.users where id=i.created_by;
    if op='status' then
      return jsonb_build_object('status','pending','id',i.id,'owner',owner_email,'expires',i.expires_at);
    end if;
    if op is distinct from 'join' or target is distinct from i.id
      or i.token_hash is distinct from encode(sha256(convert_to(command->>'proof','UTF8')),'hex')
      then return '{"status":"denied"}'; end if;
    select * into h from meal_private.households where id=i.household_id for update;
    if not coalesce((h.document #> '{settings,home,profiles}') ? i.profile_id,false)
      then return '{"status":"conflict"}'; end if;
    update meal_private.household_invites set accepted_at=clock_timestamp()
      where id=target and intended_user=actor and revoked_at is null and accepted_at is null
        and expires_at>clock_timestamp();
    if not found then return '{"status":"denied"}'; end if;
    insert into meal_private.household_users(household_id,auth_user_id,role,profile_id)
      values(i.household_id,actor,'adult',i.profile_id);
    return '{"status":"joined"}';
  end if;
  if op='status' then
    return jsonb_build_object('status','member','role',me.role,'profile',me.profile_id);
  end if;
  if me.role<>'owner' or op is null or op='join' then return '{"status":"denied"}'; end if;
  -- Remove the membership first, in the same lock order as commit_plan.
  if op='remove' then
    delete from meal_private.household_users where household_id=me.household_id
      and auth_user_id=target and role='adult';
    if not found then return '{"status":"conflict"}'; end if;
  elsif op='link' then
    perform 1 from meal_private.household_users where auth_user_id=actor for update;
  end if;
  select * into h from meal_private.households where id=me.household_id for update;
  if h.document is null then return '{"status":"conflict"}'; end if;
  update meal_private.household_invites set revoked_at=now()
    where household_id=h.id and accepted_at is null and revoked_at is null and expires_at<=now();
  if op='cancel' then
    update meal_private.household_invites set revoked_at=now() where id=target
      and household_id=h.id and accepted_at is null and revoked_at is null;
    if not found then return '{"status":"conflict"}'; end if;
  elsif op in ('link','invite') then
    if person is null or person !~ '^(A|B|adult-[a-f0-9]+)$'
      or not coalesce((h.document #> '{settings,home,profiles}') ? person,false)
      or exists(select from meal_private.household_users where household_id=h.id and profile_id=person)
      or exists(select from meal_private.household_invites where household_id=h.id and profile_id=person
        and accepted_at is null and revoked_at is null)
      then return '{"status":"conflict"}'; end if;
    if op='link' then
      update meal_private.household_users set profile_id=person where auth_user_id=actor;
    else
      if address is null or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
        or exists(select from auth.users u join meal_private.household_users m on u.id=m.auth_user_id
          where lower(u.email)=address)
        then return '{"status":"conflict"}'; end if;
      update meal_private.household_invites set revoked_at=now() where email=address
        and expires_at<=now() and accepted_at is null and revoked_at is null;
      insert into meal_private.household_invites(id,household_id,created_by,email,profile_id,token_hash)
        values(target,h.id,actor,address,person,command->>'digest');
    end if;
  elsif op not in ('list','remove') then return '{"status":"denied"}'; end if;
  return jsonb_build_object('status','roster',
    'members',(select jsonb_agg(jsonb_build_object('id',m.auth_user_id,'email',u.email,
      'role',m.role,'profile',m.profile_id) order by m.role desc,u.email)
      from meal_private.household_users m join auth.users u on u.id=m.auth_user_id where m.household_id=h.id),
    'pending',coalesce((select jsonb_agg(jsonb_build_object('id',inv.id,'email',inv.email,
      'profile',inv.profile_id,'expires',inv.expires_at) order by inv.created_at)
      from meal_private.household_invites inv where inv.household_id=h.id
        and inv.accepted_at is null and inv.revoked_at is null),'[]'::jsonb));
exception when unique_violation then return '{"status":"conflict"}';
end
$$;
create function public.meal_people(command jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select meal_private.people(command)
$$;
revoke all on function meal_private.people(jsonb),public.meal_people(jsonb) from public,anon,authenticated;
grant execute on function meal_private.people(jsonb),public.meal_people(jsonb) to authenticated;

-- Preserve the 3A conflict and item merge logic. Restrict the original write
-- entry point to owners for full document replacements. Adults use a limited
-- edit that cannot replace unrelated sections or reset the revision.
alter function meal_private.commit_plan(uuid,integer,jsonb,jsonb) rename to commit_checked;
revoke execute on function meal_private.commit_checked(uuid,integer,jsonb,jsonb) from authenticated;
create function meal_private.save_house(target uuid, expected integer, incoming jsonb, item jsonb, editing boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member_role text;
  previous jsonb;
  ver integer;
  result jsonb;
begin
  select role into member_role from meal_private.household_users
    where household_id=target and auth_user_id=auth.uid() for share;
  if not found then return '{"status":"denied"}'; end if;
  if item is null then
    if member_role<>'owner' and editing is not true then return '{"status":"denied"}'; end if;
    select generation,document into ver,previous from meal_private.households where id=target for update;
    if ver is distinct from expected then return '{"status":"conflict"}'; end if;
    if member_role='adult' then
      if previous is null or (incoming->>'revision')::bigint is distinct from (previous->>'revision')::bigint+1
        or not (
          (incoming - '{revision,pricing,shopping}'::text[]) = (previous - '{revision,pricing,shopping}'::text[])
          or (incoming - '{revision,journals}'::text[]) = (previous - '{revision,journals}'::text[])
          or ((incoming - '{revision,settings,configured,draft,shopping}'::text[])
              = (previous - '{revision,settings,configured,draft,shopping}'::text[])
              and (incoming->'configured'='true'::jsonb or incoming->'configured'=previous->'configured'))
        ) then return '{"status":"denied"}'; end if;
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
  result := meal_private.commit_checked(target,expected,incoming,item);
  return result;
end
$$;
create or replace function public.meal_write(target uuid, expected integer, incoming jsonb, item jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select meal_private.save_house(target,expected,incoming,item,false)
$$;
create function public.meal_edit(target uuid, expected integer, incoming jsonb, item jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select meal_private.save_house(target,expected,incoming,item,true)
$$;
revoke all on function meal_private.save_house(uuid,integer,jsonb,jsonb,boolean),
  public.meal_edit(uuid,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function meal_private.save_house(uuid,integer,jsonb,jsonb,boolean),
  public.meal_edit(uuid,integer,jsonb,jsonb) to authenticated;
