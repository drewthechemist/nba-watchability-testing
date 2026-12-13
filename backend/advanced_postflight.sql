-- Read-only verification after advanced installation. Run only after successful migration.
select b.admission_profile,b.requests,b.max_requests,
 not s.enabled and not ps.enabled and not qs.enabled and not c.enabled and not p.enabled and not q.enabled and not o.enabled
 and c.lease_until<=clock_timestamp() and p.lease_until<=clock_timestamp() and q.lease_until<=clock_timestamp()
 and not exists(select 1 from cron.job where jobname='hoop_live_dispatch' and active) as standby,
 (select count(*) from public.hoop_live_observations) as archived_snapshots,
 (select observed_at from public.hoop_feed where kind='live') as live_feed_observed_at,
 to_regprocedure('public.hoop_finish_v3(uuid,timestamptz,jsonb,integer,boolean,jsonb,jsonb)') is not null as finish_v3_present,
 to_regprocedure('hoop_private.dispatch_tick()') is not null as dispatch_tick_present,
 to_regprocedure('hoop_private.stop_all_live()') is not null as shutdown_present
from public.hoop_api_budget b cross join public.hoop_collector c
cross join public.hoop_player_collector p cross join public.hoop_play_collector q
cross join public.hoop_observation_control o cross join hoop_private.scheduler s
cross join hoop_private.player_scheduler ps cross join hoop_private.play_scheduler qs
where b.id=1 and c.id=1 and p.id=1 and q.id=1 and o.id=1 and s.id=1 and ps.id=1 and qs.id=1;

select n.nspname as schema_name,c.relname as table_name,c.relrowsecurity as rls,
 has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') as anon_access,
 has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') as authenticated_access
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where (n.nspname,c.relname) in (('public','hoop_player_collector'),('public','hoop_play_collector'),('hoop_private','player_scheduler'),('hoop_private','play_scheduler'))
order by 1,2;

select n.nspname as schema_name,p.proname,pg_get_function_identity_arguments(p.oid) as arguments,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
 has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute,
 p.prosecdef as security_definer
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where (n.nspname='public' and (p.proname like 'hoop_player_%' or p.proname like 'hoop_play_%' or p.proname in ('hoop_identity_read','hoop_finish_v3','hoop_api_admit','hoop_background_admit','hoop_context','hoop_finish')))
or (n.nspname='hoop_private' and p.proname in ('dispatch','dispatch_tick','dispatch_player','dispatch_play','stop_all_live'))
order by 1,2,3;
