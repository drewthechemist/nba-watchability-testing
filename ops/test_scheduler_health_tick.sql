\set ON_ERROR_STOP on
begin;
create schema hoop_private;
create schema cron;
create role anon;
create role authenticated;
create role service_role;
create table cron.job(jobid int,jobname text,active boolean);
create table cron.job_run_details(jobid int,status text,start_time timestamptz,end_time timestamptz);
create table public.hoop_api_budget(id int,day_utc date,requests int,max_requests int);
create table hoop_private.fixture(enabled boolean,feed jsonb,reservation jsonb);
create function public.hoop_scheduler_enabled() returns boolean language sql stable as $$select enabled from hoop_private.fixture$$;
create function public.hoop_scheduler_pregame() returns jsonb language sql stable as $$select feed from hoop_private.fixture$$;
create function public.hoop_scheduler_active() returns jsonb language sql stable as $$select reservation from hoop_private.fixture$$;
insert into cron.job values(3,'hoop_workflow_dispatch',true);
insert into cron.job_run_details values(3,'succeeded',now(),now());
insert into public.hoop_api_budget values(1,(now() at time zone 'UTC')::date,100,1000);
insert into hoop_private.fixture values(true,jsonb_build_object('date',(now() at time zone 'America/New_York')::date,'captured_at',now(),'complete_remaining_slate',true),null);
\ir scheduler_incidents.sql
\ir scheduler_alert_outbox.sql
\ir scheduler_health_tick.sql
do $test$
begin
 perform hoop_private.scheduler_health_tick();
 if exists(select 1 from hoop_private.scheduler_incidents) then raise exception 'healthy tick opened incident'; end if;
 update cron.job_run_details set end_time=now()-interval '6 minutes';
 update public.hoop_api_budget set requests=800;
 perform hoop_private.scheduler_health_tick();
 perform hoop_private.scheduler_health_tick();
 if (select count(*) from hoop_private.scheduler_incidents where resolved_at is null)<>2 or (select count(*) from hoop_private.scheduler_alert_outbox)<>2 then raise exception 'failure detection or deduplication failed'; end if;
 if not exists(select 1 from hoop_private.scheduler_incidents where check_name='cron_heartbeat' and severity='critical' and observations=2) then raise exception 'heartbeat failed'; end if;
 update public.hoop_api_budget set requests=1000;
 perform hoop_private.scheduler_health_tick();
 if not exists(select 1 from hoop_private.scheduler_incidents where check_name='api_budget' and severity='critical' and revision=2) then raise exception 'budget escalation failed'; end if;
 update cron.job_run_details set end_time=now();
 update public.hoop_api_budget set requests=100;
 perform hoop_private.scheduler_health_tick();
 if exists(select 1 from hoop_private.scheduler_incidents where resolved_at is null) or (select count(*) from hoop_private.scheduler_alert_outbox)<>5 then raise exception 'recovery failed'; end if;
 if exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,'hoop_private.scheduler_health_tick()','EXECUTE') or has_function_privilege(r,'hoop_private.scheduler_health_snapshot()','EXECUTE')) then raise exception 'private tick permission failed'; end if;
 raise notice 'Integrated monitoring pipeline passed';
end $test$;
rollback;
