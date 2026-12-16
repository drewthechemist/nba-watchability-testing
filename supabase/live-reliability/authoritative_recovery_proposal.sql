-- Staged migration; run only after isolated validation.
-- Keep authoritative evidence private, timestamp-fenced, and bounded to one row.
create table if not exists hoop_private.plan_recovery_evidence(
 id integer primary key check(id=1), service_date date not null, observed_at timestamptz not null,
 first_tip timestamptz,last_tip timestamptz,game_count integer not null check(game_count between 0 and 15)
);
alter table hoop_private.plan_recovery_evidence enable row level security;
revoke all on hoop_private.plan_recovery_evidence from public,anon,authenticated,service_role;
grant select,insert,update on hoop_private.plan_recovery_evidence to service_role;
-- Existing service-role RPC remains the only ingestion boundary.
create or replace function public.hoop_publish_operating_plan(p_date date,p_observed timestamptz,p_first timestamptz,p_last timestamptz,p_count integer)
returns text language plpgsql security invoker set search_path='' as $fn$
declare result text;
begin
 result:=hoop_private.publish_plan(p_date,p_observed,p_first,p_last,p_count);
 -- Copy the accepted authoritative row, not a possibly older retry.
 insert into hoop_private.plan_recovery_evidence(id,service_date,observed_at,first_tip,last_tip,game_count)
 select 1,service_date,observed_at,first_tip,last_tip,game_count from hoop_private.daily_plan where service_date=p_date
 on conflict(id) do update set service_date=excluded.service_date,observed_at=excluded.observed_at,
 first_tip=excluded.first_tip,last_tip=excluded.last_tip,game_count=excluded.game_count
 where hoop_private.plan_recovery_evidence.observed_at<excluded.observed_at;
 return result;
end $fn$;
revoke all on function public.hoop_publish_operating_plan(date,timestamptz,timestamptz,timestamptz,integer) from public,anon,authenticated;
grant execute on function public.hoop_publish_operating_plan(date,timestamptz,timestamptz,timestamptz,integer) to service_role;

create or replace function hoop_private.recover_missing_operating_plan()
returns text language plpgsql security invoker set search_path='' as $fn$
declare t timestamptz:=clock_timestamp();d date;cfg hoop_private.startup_control%rowtype;e hoop_private.plan_recovery_evidence%rowtype;n integer;
begin
 d:=(t at time zone 'America/New_York')::date;
 select * into cfg from hoop_private.startup_control where id=1 for update;
 if not found or cfg.enabled is not true then return 'disabled';end if;
 if cfg.managed_active or cfg.last_started=d then return 'session protected';end if;
 if exists(select 1 from hoop_private.daily_plan where service_date=d) then return 'plan exists';end if;
 select * into e from hoop_private.plan_recovery_evidence where id=1;
 if not found or e.service_date<>d or e.observed_at>t or e.observed_at<t-interval '18 hours'
 or (e.observed_at at time zone 'America/New_York')::date<>d
 or (e.game_count=0 and (e.first_tip is not null or e.last_tip is not null))
 or (e.game_count>0 and (e.first_tip is null or e.last_tip is null or e.first_tip>e.last_tip
 or (e.first_tip at time zone 'America/New_York')::date<>d or (e.last_tip at time zone 'America/New_York')::date<>d))
 then return 'plan unavailable';end if;
 insert into hoop_private.daily_plan(service_date,observed_at,first_tip,last_tip,game_count)
 values(d,e.observed_at,e.first_tip,e.last_tip,e.game_count)
 on conflict(service_date) do nothing;
 get diagnostics n=row_count;
 return case when n=1 then 'recovered' else 'plan exists' end;
end $fn$;
revoke all on function hoop_private.recover_missing_operating_plan() from public,anon,authenticated,service_role;
-- Do not apply the earlier pregame-derived recovery proposal alongside this version.
-- Scheduler hook is deliberately not installed until integration tests pass.
