do $$ declare t text; begin
 if not exists(select 1 from public.hoop_api_budget where id=1 and admission_profile='trial' and requests=218 and max_requests=1800) then raise exception 'budget or profile changed'; end if;
 if not exists(select 1 from public.hoop_collector where id=1 and not enabled and requests=120 and max_requests=1800) then raise exception 'score collector changed'; end if;
 if (select count(*) from public.hoop_live_observations)<>1 or not exists(select 1 from public.hoop_feed where kind='live' and payload->>'model'='fixture') then raise exception 'archive or feed changed'; end if;
 if exists(select 1 from hoop_private.scheduler where enabled) or exists(select 1 from hoop_private.player_scheduler where enabled) or exists(select 1 from hoop_private.play_scheduler where enabled) or exists(select 1 from public.hoop_player_collector where enabled) or exists(select 1 from public.hoop_play_collector where enabled) or exists(select 1 from cron.job where active) or exists(select 1 from public.hoop_observation_control where enabled) then raise exception 'unexpected activation'; end if;
 foreach t in array array['public.hoop_player_collector','public.hoop_play_collector','hoop_private.player_scheduler','hoop_private.play_scheduler'] loop
  if not (select relrowsecurity from pg_class where oid=t::regclass) or has_table_privilege('anon',t,'SELECT') or has_table_privilege('authenticated',t,'SELECT') then raise exception 'table isolation failed: %',t; end if;
 end loop;
 if has_function_privilege('anon','public.hoop_finish_v3(uuid,timestamptz,jsonb,integer,boolean,jsonb,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.hoop_player_claim(uuid)','EXECUTE') or has_function_privilege('anon','public.hoop_play_claim(uuid)','EXECUTE') then raise exception 'RPC isolation failed'; end if;
 if public.hoop_player_claim(gen_random_uuid()) is not null or public.hoop_play_claim(gen_random_uuid()) then raise exception 'optional claim available in trial'; end if;
 if hoop_private.dispatch_tick()<>'idle' or exists(select 1 from net.mock_requests) then raise exception 'idle dispatcher attempted transport'; end if;
end $$;
select 'PASS: inert baseline upgrade, preserved data and permissions' as result;
