-- Preserve the approved editions actually served in each frozen week.
-- Ratings and unfinished recipes stay in the current household document.
create or replace function meal_private.publish_weeks(target uuid,expected integer,incoming jsonb,weeks jsonb,restoring boolean)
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
      or (w ? 'editions' and (jsonb_typeof(w->'editions') is distinct from 'object'
          or (not restoring and not (coalesce(incoming #> '{settings,library,editions}','{}'::jsonb) @> (w->'editions')))))
      or (w - '{start,revision,at,catalog,engine,name,zone,people,list,bags,status,editions}'::text[]) <> '{}'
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
