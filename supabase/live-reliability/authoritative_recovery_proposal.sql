-- Authoritative recovery proposal. No scheduler activation here.
-- Only the existing authenticated operating-plan RPC can stage evidence.
-- Never derive a full day from public pregame/remaining-slate rankings.
create table if not exists hoop_private.plan_recovery_evidence(
 id integer primary key check(id=1), service_date date not null, observed_at timestamptz not null,
 first_tip timestamptz,last_tip timestamptz,game_count integer not null check(game_count between 0 and 15),
 check(isfinite(service_date) and isfinite(observed_at)),
 check((game_count=0 and first_tip is null and last_tip is null) or
       (game_count>0 and first_tip is not null and last_tip is not null and
        isfinite(first_tip) and isfinite(last_tip) and first_tip<=last_tip))
);
alter table hoop_private.plan_recovery_evidence enable row level security;
revoke all on hoop_private.plan_recovery_evidence from public,anon,authenticated,service_role;
grant select,insert,update on hoop_private.plan_recovery_evidence to service_role;

create or replace function hoop_private.valid_authoritative_plan(p_now timestamptz,p_date date,p_observed timestamptz,p_first timestamptz,p_last timestamptz,p_count integer)
returns boolean language sql stable security invoker set search_path='' as $fn$
 select coalesce(
 isfinite(p_now) and isfinite(p_date) and isfinite(p_observed)
 and p_date=(p_now at time zone 'America/New_York')::date
 and (p_observed at time zone 'America/New_York')::date=p_date
 and p_observed<=p_now and p_observed>=p_now-interval '18 hours'
 and p_count between 0 and 15
 and ((p_count=0 and p_first is null and p_last is null)
 or (p_count>0 and isfinite(p_first) and isfinite(p_last)
 and p_first<=p_last and (p_first at time zone 'America/New_York')::date=p_date
 and (p_last at time zone 'America/New_York')::date=p_date)),false);
$fn$;
revoke all on function hoop_private.valid_authoritative_plan(timestamptz,date,timestamptz,timestamptz,timestamptz,integer) from public,anon,authenticated,service_role;
grant execute on function hoop_private.valid_authoritative_plan(timestamptz,date,timestamptz,timestamptz,timestamptz,integer) to service_role;

create or replace function public.hoop_publish_operating_plan(p_date date,p_observed timestamptz,p_first timestamptz,p_last timestamptz,p_count integer)
returns text language plpgsql security invoker set search_path='' as $fn$
declare e hoop_private.plan_recovery_evidence%rowtype; result text;
begin
 if not hoop_private.valid_authoritative_plan(clock_timestamp(),p_date,p_observed,p_first,p_last,p_count)
 then raise exception 'invalid operating plan' using errcode='22023';end if;
 -- Commit the trusted input even if application fails inside the nested subtransaction.
 -- Never accept a stale retry over newer evidence or replace equal-time evidence.
 insert into hoop_private.plan_recovery_evidence(id,service_date,observed_at,first_tip,last_tip,game_count)
 values(1,p_date,p_observed,p_first,p_last,p_count)
 on conflict(id) do update set service_date=excluded.service_date,observed_at=excluded.observed_at,
 first_tip=excluded.first_tip,last_tip=excluded.last_tip,game_count=excluded.game_count
 where hoop_private.plan_recovery_evidence.observed_at<excluded.observed_at;
 select * into e from hoop_private.plan_recovery_evidence where id=1;
 if not found or not hoop_private.valid_authoritative_plan(clock_timestamp(),e.service_date,e.observed_at,e.first_tip,e.last_tip,e.game_count)
 then raise exception 'authoritative evidence unavailable' using errcode='22023';end if;
 begin
  result:=hoop_private.publish_plan(e.service_date,e.observed_at,e.first_tip,e.last_tip,e.game_count);
 exception when others then
  -- No fabricated success. Gateway/publisher must recognize queued separately.
  return 'queued';
 end;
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
 if cfg.managed_active is true or cfg.last_started=d then return 'session protected';end if;
 if exists(select 1 from hoop_private.daily_plan where service_date=d) then return 'plan exists';end if;
 select * into e from hoop_private.plan_recovery_evidence where id=1;
 if not found or not hoop_private.valid_authoritative_plan(t,e.service_date,e.observed_at,e.first_tip,e.last_tip,e.game_count)
 then return 'plan unavailable';end if;
 insert into hoop_private.daily_plan(service_date,observed_at,first_tip,last_tip,game_count)
 values(d,e.observed_at,e.first_tip,e.last_tip,e.game_count)
 on conflict(service_date) do nothing;
 get diagnostics n=row_count;
 return case when n=1 then 'recovered' else 'plan exists' end;
end $fn$;
revoke all on function hoop_private.recover_missing_operating_plan() from public,anon,authenticated,service_role;
-- Supersedes operating_plan_recovery_proposal.sql. Do not apply that older pregame-derived proposal.
-- If the gateway never receives a valid plan, evidence cannot be invented; monitoring must alert.
