-- Local contract test only. Loaded into disposable Postgres by web/server/shopping-sync.test.ts.
-- The runner supplies synthetic auth.users and auth.uid(). Never install in a project.
create schema shopping_test;
revoke all on schema shopping_test from public;
grant usage on schema shopping_test to authenticated;

create table shopping_test.households (id uuid primary key);
create table shopping_test.household_users (
  household_id uuid references shopping_test.households,
  auth_user_id uuid references auth.users,
  role text not null check (role in ('owner', 'adult')),
  primary key (household_id, auth_user_id)
);
create index membership_by_user on shopping_test.household_users (auth_user_id, household_id);

-- Purchases are canonical outputs of the planner's purchase() function.
create table shopping_test.weekly_plans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references shopping_test.households,
  week_start date not null check (extract(dow from week_start) = 0),
  revision integer not null check (revision > 0),
  purchases jsonb not null check (jsonb_typeof(purchases) = 'object'),
  unique (household_id, week_start, revision),
  unique (household_id, week_start, id),
  unique (household_id, id)
);
create table shopping_test.week_heads (
  household_id uuid references shopping_test.households,
  week_start date,
  plan_id uuid not null,
  primary key (household_id, week_start),
  foreign key (household_id, week_start, plan_id)
    references shopping_test.weekly_plans (household_id, week_start, id)
);
create table shopping_test.grocery_checks (
  household_id uuid references shopping_test.households,
  plan_id uuid,
  item_key text,
  checked boolean not null default false,
  version integer not null default 0 check (version >= 0),
  updated_by uuid references auth.users,
  updated_at timestamptz not null default now(),
  primary key (household_id, plan_id, item_key),
  foreign key (household_id, plan_id) references shopping_test.weekly_plans (household_id, id)
);
create index checks_by_actor on shopping_test.grocery_checks (updated_by);

alter table shopping_test.household_users enable row level security;
create policy own_membership on shopping_test.household_users for select to authenticated
  using (auth_user_id = (select auth.uid()));
alter table shopping_test.households enable row level security;
create policy own_household on shopping_test.households for select to authenticated
  using (id in (select household_id from shopping_test.household_users));
alter table shopping_test.week_heads enable row level security;
create policy own_heads on shopping_test.week_heads for select to authenticated
  using (household_id in (select household_id from shopping_test.household_users));
alter table shopping_test.weekly_plans enable row level security;
create policy own_plans on shopping_test.weekly_plans for select to authenticated
  using (household_id in (select household_id from shopping_test.household_users));
alter table shopping_test.grocery_checks enable row level security;
create policy own_checks on shopping_test.grocery_checks for select to authenticated
  using (household_id in (select household_id from shopping_test.household_users));
revoke all on all tables in schema shopping_test from public, anon, authenticated;
grant select on all tables in schema shopping_test to authenticated;

-- Only the two constrained operations below can mutate a week. Both recheck
-- membership first, even for a client with a previously issued session.
create function shopping_test.publish_week(
  house uuid, sunday date, expected integer, purchases jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  previous shopping_test.weekly_plans%rowtype;
  published uuid;
begin
  perform 1 from shopping_test.household_users
    where household_id = house and auth_user_id = actor for share;
  if actor is null or not found then raise insufficient_privilege; end if;
  -- A household always exists, even before its first Sunday is published.
  perform 1 from shopping_test.households where id = house for update;
  select p.* into previous from shopping_test.week_heads h
    join shopping_test.weekly_plans p on p.id = h.plan_id and p.household_id = h.household_id
    where h.household_id = house and h.week_start = sunday;
  if expected is distinct from coalesce(previous.revision, 0) then
    raise exception 'PLAN_CONFLICT';
  end if;
  insert into shopping_test.weekly_plans (household_id, week_start, revision, purchases)
    values (house, sunday, expected + 1, purchases) returning id into published;
  insert into shopping_test.grocery_checks (household_id, plan_id, item_key, checked)
    select house, published, item.key, coalesce(old.checked, false)
    from jsonb_each(purchases) item
    left join shopping_test.grocery_checks old
      on old.household_id = house and old.plan_id = previous.id and old.item_key = item.key
      and previous.purchases -> item.key = item.value;
  insert into shopping_test.week_heads values (house, sunday, published)
    on conflict (household_id, week_start) do update set plan_id = excluded.plan_id;
  return published;
end;
$$;

create function shopping_test.set_checked(
  house uuid, plan uuid, item text, desired boolean, expected integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  current_item shopping_test.grocery_checks%rowtype;
  result text := 'OK';
begin
  perform 1 from shopping_test.household_users
    where household_id = house and auth_user_id = actor for share;
  if actor is null or not found then raise insufficient_privilege; end if;
  -- Other check writers can share this lock. Publishing requires it exclusively.
  perform 1 from shopping_test.households where id = house for share;
  if not exists (select from shopping_test.week_heads where household_id = house and plan_id = plan)
    then raise exception 'PLAN_CONFLICT'; end if;
  select * into strict current_item from shopping_test.grocery_checks
    where household_id = house and plan_id = plan and item_key = item for update;
  if current_item.checked is distinct from desired then
    if current_item.version is distinct from expected then
      result := 'ITEM_CONFLICT';
    else
      update shopping_test.grocery_checks
        set checked = desired, version = version + 1, updated_by = actor, updated_at = now()
        where household_id = house and plan_id = plan and item_key = item
        returning * into current_item;
    end if;
  end if;
  return jsonb_build_object('status', result, 'row', to_jsonb(current_item));
end;
$$;
revoke execute on all functions in schema shopping_test from public, anon, authenticated;
grant execute on function shopping_test.publish_week(uuid, date, integer, jsonb),
  shopping_test.set_checked(uuid, uuid, text, boolean, integer) to authenticated;
