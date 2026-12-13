-- Operator-only ingestion, no public API or collector activation.
alter table hoop_private.daily_plan add column game_count integer not null default 0
 check(game_count between 0 and 15);
alter table hoop_private.daily_plan add constraint plan_count_consistency
 check((game_count=0 and first_tip is null and last_tip is null) or
 (game_count>0 and first_tip is not null and last_tip is not null));
create function hoop_private.publish_plan(p_date date,p_observed timestamptz,p_first timestamptz,p_last timestamptz,p_count integer)
returns text language plpgsql security invoker set search_path='' as $$
declare t timestamptz:=clock_timestamp(); n integer;
begin
 if p_date is null or p_observed is null or p_count is null or p_count not between 0 and 15
 or p_date<>(t at time zone 'America/New_York')::date
 or (p_observed at time zone 'America/New_York')::date<>p_date
 or p_observed>t or p_observed<t-interval '18 hours'
 or (p_count=0 and (p_first is not null or p_last is not null))
 or (p_count>0 and (p_first is null or p_last is null or p_first>p_last
 or (p_first at time zone 'America/New_York')::date<>p_date
 or (p_last at time zone 'America/New_York')::date<>p_date))
 then raise exception 'invalid operating plan' using errcode='22023';end if;
 insert into hoop_private.daily_plan(service_date,observed_at,first_tip,last_tip,game_count)
 values(p_date,p_observed,p_first,p_last,p_count)
 on conflict(service_date) do update set observed_at=excluded.observed_at,
 first_tip=excluded.first_tip,last_tip=excluded.last_tip,game_count=excluded.game_count
 where hoop_private.daily_plan.observed_at<excluded.observed_at;
 get diagnostics n=row_count;
 return case when n=1 then 'published' else 'unchanged' end;
end;
$$;
revoke all on function hoop_private.publish_plan(date,timestamptz,timestamptz,timestamptz,integer) from public,anon,authenticated,service_role;
