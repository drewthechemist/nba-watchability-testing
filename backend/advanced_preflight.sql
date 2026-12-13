-- Read-only preflight for baseline-to-GOAT installation. No credentials or raw payloads.
select
 not s.enabled and not c.enabled and c.lease_until<=clock_timestamp() and not o.enabled
 and not exists(select 1 from cron.job where jobname='hoop_live_dispatch' and active) as standby,
 (select count(*) from cron.job where jobname='hoop_live_dispatch')=1 as cron_present,
 not exists(select 1 from information_schema.columns where table_schema='public' and table_name='hoop_api_budget' and column_name='admission_profile') as baseline_profile,
 to_regclass('public.hoop_player_collector') is null and to_regclass('public.hoop_play_collector') is null
 and to_regclass('hoop_private.player_scheduler') is null and to_regclass('hoop_private.play_scheduler') is null as optional_tables_absent,
 to_regprocedure('public.hoop_finish_v2(uuid,timestamptz,jsonb,integer,boolean,jsonb)') is not null as finish_v2_present,
 to_regprocedure('public.hoop_finish_v3(uuid,timestamptz,jsonb,integer,boolean,jsonb,jsonb)') is null as finish_v3_absent,
 to_regprocedure('hoop_private.dispatch_tick()') is null as unified_dispatch_absent,
 not has_function_privilege('anon','public.hoop_finish(uuid,timestamptz,jsonb,integer,boolean)','EXECUTE') as anon_finish_blocked,
 b.requests as recorded_requests,b.max_requests as recorded_cap,
 (select count(*) from public.hoop_live_observations) as archived_snapshots
from hoop_private.scheduler s cross join public.hoop_collector c cross join public.hoop_observation_control o cross join public.hoop_api_budget b
where s.id=1 and c.id=1 and o.id=1 and b.id=1;
