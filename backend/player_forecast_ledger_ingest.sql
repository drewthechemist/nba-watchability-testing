create or replace function public.hoop_ingest_player_forecast_ledger(p_records jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare r jsonb; m jsonb; g bigint; d date; n integer; old jsonb; inserted integer:=0; repeated integer:=0; k text; v numeric;
begin
 if jsonb_typeof(p_records) is distinct from 'array' or jsonb_array_length(p_records) not between 1 and 100 then raise exception 'invalid batch'; end if;
 perform pg_advisory_xact_lock(728910211);
 for r in select value from jsonb_array_elements(p_records) loop
 if r->>'version' is distinct from 'player-game-ledger-v1' or r->>'visibility' is distinct from 'private' or r->>'promotion' is distinct from 'blocked' then raise exception 'invalid version or visibility'; end if;
 g:=(r->>'game_id')::bigint; d:=(r->>'game_date')::date;
 select b.record_count into n from hoop_private.research_export_batches b join hoop_private.research_export_receipts e using(slate_date,game_id,dataset,sha256) join hoop_private.predictive_final_coverage c using(game_id) where b.game_id=g and b.slate_date=d and b.dataset='player' and c.missing_alerted_count=0 and c.player_count>=10 and b.sha256=encode(extensions.digest(b.payload::text,'sha256'),'hex');
 if n is null or (r->>'archive_count')::int is distinct from n or coalesce((r->>'final_count')::int,0) not between 10 and 60 then raise exception 'uncertified game'; end if;
 if jsonb_typeof(r->'models') is distinct from 'array' or jsonb_array_length(r->'models')<>3 or (select count(distinct x->>'strategy') from jsonb_array_elements(r->'models') x)<>3 then raise exception 'invalid models'; end if;
 for m in select value from jsonb_array_elements(r->'models') loop
 if coalesce(m->>'strategy','') not in ('acceleration','sustained','combined') then raise exception 'invalid strategy'; end if;
 foreach k in array array['forecasts','resolved','hits','misses','eligible','detected','lead_samples','absolute_error_sum','lead_seconds_sum'] loop
 if jsonb_typeof(m->k) is distinct from 'number' then raise exception 'invalid metric'; end if;
 v:=(m->>k)::numeric;
 if v<0 or v>10000000 or (k not in ('absolute_error_sum','lead_seconds_sum') and (v<>trunc(v) or v>60)) then raise exception 'invalid metric range'; end if;
 end loop;
 if (m->>'resolved')::int>(m->>'forecasts')::int or (m->>'hits')::int+(m->>'misses')::int<>(m->>'resolved')::int or (m->>'detected')::int>(m->>'eligible')::int or (m->>'lead_samples')::int>(m->>'detected')::int then raise exception 'inconsistent metrics'; end if;
 end loop;
 if (select count(distinct x->>'eligible') from jsonb_array_elements(r->'models') x)<>1 then raise exception 'inconsistent denominator'; end if;
 select record into old from hoop_private.player_forecast_game_ledger where version='player-game-ledger-v1' and game_id=g;
 if found then if old<>r then raise exception 'conflicting game record'; end if; repeated:=repeated+1;
 else insert into hoop_private.player_forecast_game_ledger(version,game_id,game_date,record) values('player-game-ledger-v1',g,d,r); inserted:=inserted+1; end if;
 end loop;
 return jsonb_build_object('inserted',inserted,'repeated',repeated);
end $$;
revoke all on function public.hoop_ingest_player_forecast_ledger(jsonb) from public,anon,authenticated;
grant execute on function public.hoop_ingest_player_forecast_ledger(jsonb) to service_role;