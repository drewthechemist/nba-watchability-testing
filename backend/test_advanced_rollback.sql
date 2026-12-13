do $$ begin
 if exists(select 1 from information_schema.columns where table_schema='public' and table_name='hoop_api_budget' and column_name='admission_profile') then raise exception 'partial profile installation'; end if;
 if to_regclass('public.hoop_player_collector') is not null or to_regclass('public.hoop_play_collector') is not null then raise exception 'partial collector installation'; end if;
 if to_regprocedure('public.hoop_finish_v3(uuid,timestamptz,jsonb,integer,boolean,jsonb,jsonb)') is not null then raise exception 'partial RPC installation'; end if;
 if (select requests from public.hoop_api_budget where id=1)<>218 then raise exception 'budget changed'; end if;
 if (select count(*) from public.hoop_live_observations)<>1 then raise exception 'archive changed'; end if;
end $$;
