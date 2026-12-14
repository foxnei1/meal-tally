-- Weekly results live outside the hot document. Only an explicit owner restore
-- replaces the archive. Ordinary publications cannot rewrite an earlier week.
create table meal_private.weekly_plans (
  household_id uuid not null references meal_private.households(id) on delete cascade,
  week_start date not null check (extract(dow from week_start)=0),
  revision bigint not null check (revision>0),
  published_at timestamptz not null default now(),
  author uuid default auth.uid(),
  snapshot jsonb not null,
  primary key(household_id,week_start,revision)
);
alter table meal_private.weekly_plans enable row level security;
revoke all on meal_private.weekly_plans from public,anon,authenticated;

create function meal_private.publish_weeks(target uuid,expected integer,incoming jsonb,weeks jsonb,restoring boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who text;
  prior bigint;
  next_rev bigint := (incoming->>'revision')::bigint;
  reply jsonb;
  w jsonb;
begin
  select role into who from meal_private.household_users
    where household_id=target and auth_user_id=auth.uid() for share;
  if not found or (restoring and who<>'owner') then return '{"status":"denied"}'; end if;
  select coalesce((document->>'revision')::bigint,0) into prior from meal_private.households
    where id=target and generation=expected for update;
  if not found then return '{"status":"conflict"}'; end if;
  if restoring is null or jsonb_typeof(weeks) is distinct from 'array'
    or octet_length(weeks::text)>20971520 or incoming ? 'history'
    or (not restoring and (next_rev<>prior+1 or jsonb_array_length(weeks)>6))
    then return '{"status":"invalid"}'; end if;
  for w in select value from jsonb_array_elements(weeks) loop
    if jsonb_typeof(w->'people') is distinct from 'object' or w->>'catalog' is distinct from incoming->>'catalog'
      or (w->>'revision')::bigint not between 1 and next_rev
      or (not restoring and (w->>'revision')::bigint not in (prior,next_rev))
      or not (w ?& array['revision','start','at','people','list','bags'])
      or (w - '{start,revision,at,catalog,engine,name,zone,people,list,bags,status}'::text[]) <> '{}'
      then return '{"status":"invalid"}'; end if;
  end loop;
  reply := meal_private.save_house(target,expected,incoming,null,not restoring);
  if reply->>'status' is distinct from 'loaded' then return reply; end if;
  if restoring then delete from meal_private.weekly_plans where household_id=target; end if;
  insert into meal_private.weekly_plans(household_id,week_start,revision,snapshot)
    select target,(value->>'start')::date,(value->>'revision')::bigint,value
    from jsonb_array_elements(weeks)
    on conflict do nothing;
  return reply;
end $$;

create function meal_private.read_weeks(target uuid,expected integer,skip_rows integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from meal_private.household_users
      where household_id=target and auth_user_id=auth.uid()) then return '{"status":"denied"}'; end if;
  if not exists(select 1 from meal_private.households where id=target and generation=expected)
    then return '{"status":"conflict"}'; end if;
  if skip_rows is null or skip_rows<0 then return '{"status":"invalid"}'; end if;
  return jsonb_build_object('status','history','weeks',coalesce((
    select jsonb_agg(snapshot order by week_start desc,revision desc) from (
      select week_start,revision,snapshot from meal_private.weekly_plans where household_id=target
        order by week_start desc,revision desc limit 24 offset skip_rows
    ) page),'[]'::jsonb));
end $$;
create function public.meal_publish(target uuid,expected integer,incoming jsonb,weeks jsonb,restoring boolean)
returns jsonb language sql security invoker set search_path='' as $$
  select meal_private.publish_weeks(target,expected,incoming,weeks,restoring)
$$;
create function public.meal_history(target uuid,expected integer,skip_rows integer)
returns jsonb language sql stable security invoker set search_path='' as $$
  select meal_private.read_weeks(target,expected,skip_rows)
$$;
revoke all on function public.meal_publish(uuid,integer,jsonb,jsonb,boolean),
  public.meal_history(uuid,integer,integer),meal_private.publish_weeks(uuid,integer,jsonb,jsonb,boolean),
  meal_private.read_weeks(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.meal_publish(uuid,integer,jsonb,jsonb,boolean),
  public.meal_history(uuid,integer,integer),meal_private.publish_weeks(uuid,integer,jsonb,jsonb,boolean),
  meal_private.read_weeks(uuid,integer,integer) to authenticated;
