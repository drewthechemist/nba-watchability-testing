-- Private operator status report for Supabase SQL editor. No writes or external calls.
-- Returns one JSON object. No credentials, raw request headers, or user information.
with jobs as (
 select j.jobname,j.active,j.schedule,
 (select max(d.end_time) from cron.job_run_details d where d.jobid=j.jobid and d.status='succeeded') as last_success,
 (select count(*) from cron.job_run_details d where d.jobid=j.jobid and d.status='failed' and d.start_time>=now()-interval '24 hours') as failures_24h
 from cron.job j where j.jobname in ('hoop_live_dispatch','hoop_workflow_dispatch','hoop_scheduler_health')
), budget as (
 select day_utc,requests,max_requests,round(100.0*requests/nullif(max_requests,0),2) as used_pct
 from public.hoop_api_budget where id=1
), collections as (
 select slot_key,kind,state,github_run_id,claimed_at,updated_at
 from hoop_private.workflow_dispatch_ledger order by claimed_at desc limit 10
), incidents as (
 select id,check_name,severity,opened_at,last_seen_at,observations,revision
 from hoop_private.scheduler_incidents where resolved_at is null order by opened_at desc limit 50
), checks as (select * from hoop_private.scheduler_health_snapshot())
select jsonb_build_object(
 'checked_at',now(),
 'health',coalesce((select jsonb_agg(to_jsonb(c) order by check_name) from checks c),'[]'::jsonb),
 'jobs',coalesce((select jsonb_agg(to_jsonb(j) order by jobname) from jobs j),'[]'::jsonb),
 'monitor_heartbeat',case when not exists(select 1 from jobs where jobname='hoop_scheduler_health' and active and last_success>=now()-interval '11 minutes') then 'critical' else 'ok' end,
 'budget',(select to_jsonb(b) from budget b),
 'pregame',public.hoop_scheduler_pregame(),
 'active_reservation',public.hoop_scheduler_active(),
 'recent_collections',coalesce((select jsonb_agg(to_jsonb(c) order by claimed_at desc) from collections c),'[]'::jsonb),
 'open_incident_count',(select count(*) from hoop_private.scheduler_incidents where resolved_at is null),
 'open_incidents',coalesce((select jsonb_agg(to_jsonb(i) order by opened_at desc) from incidents i),'[]'::jsonb),
 'recorded_alert_events',(select count(*) from hoop_private.scheduler_alert_outbox)
) as operator_status;
