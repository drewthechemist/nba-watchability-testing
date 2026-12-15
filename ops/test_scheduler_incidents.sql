\set ON_ERROR_STOP on
begin;
create schema hoop_private;
create role anon;
create role authenticated;
create role service_role;
\ir scheduler_incidents.sql
\ir scheduler_alert_outbox.sql
do $test$
declare baseline jsonb; warning jsonb; critical jsonb; running jsonb; first_id bigint;
begin
 select jsonb_agg(jsonb_build_object('check_name',n,'severity','ok') order by n) into baseline from unnest(array['scheduler_gate','cron_enabled','cron_heartbeat','reservation','slate_freshness','api_budget']) n;
 select jsonb_agg(case when x->>'check_name'='reservation' then x||'{"severity":"warning"}'::jsonb else x end) into warning from jsonb_array_elements(baseline) x;
 select jsonb_agg(case when x->>'check_name'='reservation' then x||'{"severity":"critical"}'::jsonb else x end) into critical from jsonb_array_elements(baseline) x;
 select jsonb_agg(case when x->>'check_name'='reservation' then x||'{"severity":"running"}'::jsonb else x end) into running from jsonb_array_elements(baseline) x;
 perform hoop_private.record_scheduler_health(baseline);
 if exists(select 1 from hoop_private.scheduler_incidents) then raise exception 'healthy snapshot opened incident'; end if;
 perform hoop_private.record_scheduler_health(warning);
 select id into strict first_id from hoop_private.scheduler_incidents;
 perform hoop_private.record_scheduler_health(warning);
 if not exists(select 1 from hoop_private.scheduler_incidents where id=first_id and observations=2 and revision=1) or (select count(*) from hoop_private.scheduler_incidents)<>1 then raise exception 'deduplication failed'; end if;
 perform hoop_private.record_scheduler_health(critical);
 if not exists(select 1 from hoop_private.scheduler_incidents where id=first_id and severity='critical' and revision=2) then raise exception 'escalation failed'; end if;
 perform hoop_private.record_scheduler_health(running);
 if not exists(select 1 from hoop_private.scheduler_incidents where id=first_id and resolved_at is null and revision=2) then raise exception 'premature resolution'; end if;
 begin
 perform hoop_private.record_scheduler_health('[]'::jsonb);
 raise exception 'accepted invalid input';
 exception when others then if sqlerrm<>'incomplete health snapshot' then raise; end if;
 end;
 perform hoop_private.record_scheduler_health(baseline);
 if not exists(select 1 from hoop_private.scheduler_incidents where id=first_id and resolved_at is not null and revision=3) then raise exception 'resolution failed'; end if;
 perform hoop_private.record_scheduler_health(warning);
 if (select count(*) from hoop_private.scheduler_incidents)<>2 or not exists(select 1 from hoop_private.scheduler_incidents where id<>first_id and resolved_at is null and revision=1) then raise exception 'recurrence failed'; end if;
 if exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_table_privilege(r,'hoop_private.scheduler_incidents','SELECT') or has_function_privilege(r,'hoop_private.record_scheduler_health(jsonb)','EXECUTE')) then raise exception 'permissions failed'; end if;
 if (select count(*) from hoop_private.scheduler_alert_outbox)<>4 then raise exception 'outbox deduplication failed'; end if;
 if (select array_agg(event_kind order by revision) from hoop_private.scheduler_alert_outbox where incident_id=first_id) is distinct from array['opened','changed','resolved'] then raise exception 'outbox lifecycle failed'; end if;
 if exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_table_privilege(r,'hoop_private.scheduler_alert_outbox','SELECT') or has_function_privilege(r,'hoop_private.capture_scheduler_alert()','EXECUTE')) then raise exception 'outbox permissions failed'; end if;
 raise notice 'All incident lifecycle, outbox and privilege assertions passed';
end $test$;
rollback;
