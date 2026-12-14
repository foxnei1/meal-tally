-- Pilot accounts have one household each. Membership is provisioned out of band.
-- Keep both the data and the only privileged function outside the Data API.
create schema meal_private;
revoke all on schema meal_private from public, anon, authenticated;
grant usage on schema meal_private to authenticated;

create table meal_private.households (
  id uuid primary key default gen_random_uuid(),
  generation integer not null default 0 check (generation >= 0),
  plan_changed integer not null default 0 check (plan_changed between 0 and generation),
  item_changes jsonb not null default '{}',
  document jsonb,
  saved_at timestamptz,
  check ((generation = 0 and document is null and saved_at is null)
    or (generation > 0 and document is not null and saved_at is not null))
);
create table meal_private.household_users (
  household_id uuid references meal_private.households (id) on delete cascade,
  auth_user_id uuid references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'adult')),
  primary key (household_id, auth_user_id),
  unique (auth_user_id)
);
alter table meal_private.households enable row level security;
alter table meal_private.household_users enable row level security;
create policy self_only on meal_private.household_users for select to authenticated
  using (auth_user_id = (select auth.uid()));
create policy member_read on meal_private.households for select to authenticated
  using (id in (select household_id from meal_private.household_users));
revoke all on all tables in schema meal_private from public, anon, authenticated;
grant select on meal_private.household_users, meal_private.households to authenticated;

-- Reads always check membership, including lightweight refreshes.
create function public.meal_read(known_house uuid, known_version integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce((
    select case when h.id = known_house and h.generation = known_version
      then jsonb_build_object('status','current')
      else jsonb_build_object('status','loaded','house',h.id,'version',h.generation,
                              'savedAt',h.saved_at,'plan',h.document)
      end
    from meal_private.households h
    join meal_private.household_users u on u.household_id = h.id
    where u.auth_user_id = (select auth.uid())
  ), '{"status":"denied"}'::jsonb)
$$;

-- Serialize publication and item edits under the same lock. The global generation
-- is independent of the planner's revision, which can jump on a backup restore.
create function meal_private.commit_plan(target uuid, expected integer, incoming jsonb, item jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  h meal_private.households%rowtype;
  wk text := item->>'week';
  food text := item->>'food';
  item_id text := wk || '/' || food;
  desired jsonb := nullif(item->'purchase','null'::jsonb);
  already boolean := false;
begin
  perform 1 from meal_private.household_users
    where auth_user_id = auth.uid() and household_id = target for share;
  if not found then return '{"status":"denied"}'; end if;
  select * into strict h from meal_private.households where id = target for update;
  if expected is null or expected < 0 or expected > h.generation
    or (item is null and expected <> h.generation)
    or (item is not null and (h.document is null or expected < h.plan_changed)) then
    return '{"status":"conflict"}';
  end if;
  if item is not null then
    if wk is null or wk !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or food is null or food !~ '^[a-z][a-z0-9_]{0,99}$'
      or not (item ? 'purchase') or (desired is not null and jsonb_typeof(desired) <> 'object') then
      return '{"status":"invalid"}';
    end if;
    already := (h.document #> array['shopping',wk,food]) is not distinct from desired;
    if not already then
      if (h.item_changes->>item_id)::integer > expected then return '{"status":"conflict"}'; end if;
      incoming := h.document;
      if desired is null then
        incoming := incoming #- array['shopping',wk,food];
      else
        incoming := jsonb_set(incoming, array['shopping',wk],
          coalesce(incoming #> array['shopping',wk], '{}') || jsonb_build_object(food,desired));
      end if;
      incoming := jsonb_set(incoming, '{revision}', to_jsonb((h.document->>'revision')::bigint + 1));
      h.item_changes := h.item_changes || jsonb_build_object(item_id,h.generation+1);
    end if;
  else
    h.plan_changed := h.generation + 1;
    h.item_changes := '{}';
  end if;
  if not already then
    if incoming is null or octet_length(incoming::text) > 2097152
      or (incoming->'version') is distinct from '6'::jsonb
      or jsonb_typeof(incoming->'settings') is distinct from 'object'
      or jsonb_typeof(incoming->'journals') is distinct from 'object'
      or jsonb_typeof(incoming->'shopping') is distinct from 'object'
      or jsonb_typeof(incoming->'revision') is distinct from 'number'
      or (incoming->>'revision')::bigint <= coalesce((h.document->>'revision')::bigint,0)
      then return '{"status":"invalid"}'; end if;
    update meal_private.households set document = incoming, saved_at = clock_timestamp(),
      generation = h.generation + 1, item_changes = h.item_changes, plan_changed = h.plan_changed
      where id = h.id returning * into h;
  end if;
  return jsonb_build_object('status','loaded','house',h.id,'version',h.generation,
                            'savedAt',h.saved_at,'plan',h.document);
end;
$$;
create function public.meal_write(target uuid, expected integer, incoming jsonb, item jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select meal_private.commit_plan(target,expected,incoming,item)
$$;
revoke execute on function public.meal_read(uuid,integer),
  public.meal_write(uuid,integer,jsonb,jsonb), meal_private.commit_plan(uuid,integer,jsonb,jsonb)
  from public, anon, authenticated;
grant execute on function public.meal_read(uuid,integer),
  public.meal_write(uuid,integer,jsonb,jsonb), meal_private.commit_plan(uuid,integer,jsonb,jsonb)
  to authenticated;
