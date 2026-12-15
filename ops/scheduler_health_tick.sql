-- Install after incidents and outbox. Private, operator-only; no external calls.
create function hoop_private.scheduler_health_snapshot()
returns table(check_name text,severity text)
language sql stable security invoker set search_path='' as $$
with t as (select now() as ts, now() at time zone 'America/New_York' as et),
c as (select active from cron.job where jobname='hoop_workflow_dispatch'),
r as (select max(end_time) filter(where status='succeeded') as last_success,
 count(*) filter(where status='failed' and start_time>now()-interval '30 minutes') as recent_failures
 from cron.job_run_details where jobid=(select jobid from cron.job where jobname='hoop_workflow_dispatch')),
p as (select public.hoop_scheduler_pregame() as feed,public.hoop_scheduler_active() as reservation,public.hoop_scheduler_enabled() as enabled),
b as (select day_utc,requests,max_requests from public.hoop_api_budget where id=1),
checks as (
 select 'scheduler_gate' as check_name,case when enabled is true then 'ok' else 'critical' end as severity from p
 union all select 'cron_enabled',case when (select active from c) is true then 'ok' else 'critical' end
 union all select 'cron_heartbeat',case when last_success is null or last_success<now()-interval '5 minutes' then 'critical' when recent_failures>0 then 'warning' else 'ok' end from r
 union all select 'reservation',case when reservation is null then 'ok' when reservation->>'state'='uncertain' then 'critical' when (reservation->>'claimed_at')::timestamptz<now()-interval '30 minutes' then 'warning' else 'running' end from p
 union all select 'slate_freshness',case when et::time<'06:00'::time then 'not_due' when feed->>'date' is distinct from et::date::text or coalesce((feed->>'complete_remaining_slate')::boolean,false)=false then 'critical' when (feed->>'captured_at')::timestamptz < ((et::date + case when et::time>='14:00'::time then '13:00'::time else '05:00'::time end) at time zone 'America/New_York') then 'warning' else 'ok' end from p cross join t
 union all select 'api_budget',case when not exists(select 1 from b) then 'critical' when (select day_utc from b) is distinct from (now() at time zone 'UTC')::date then 'warning' when (select max_requests from b)<=0 or (select requests from b)>=(select max_requests from b) then 'critical' when (select requests::numeric/nullif(max_requests,0) from b)>=0.8 then 'warning' else 'ok' end
)
select * from checks order by case severity when 'critical' then 1 when 'warning' then 2 when 'running' then 3 else 4 end,check_name;

$$;
revoke all on function hoop_private.scheduler_health_snapshot() from public,anon,authenticated,service_role;
create function hoop_private.scheduler_health_tick()
returns void language plpgsql security invoker set search_path='' as $$
declare snapshot jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(483172,10);
 select jsonb_agg(to_jsonb(s)) into snapshot from hoop_private.scheduler_health_snapshot() s;
 perform hoop_private.record_scheduler_health(snapshot);
end $$;
revoke all on function hoop_private.scheduler_health_tick() from public,anon,authenticated,service_role;
-- Activation requires separately approved operator-owned pg_cron job.
-- Suggested cadence: every 5 minutes. No delivery worker or network requests.
