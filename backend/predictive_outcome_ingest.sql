create function public.hoop_predictive_outcome_context() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('game_id',g.game_id,'observed',g.observed,'players',g.players)),'[]'::jsonb) from (
 select ids.game_id,exists(select 1 from hoop_private.predictive_observation_coverage c where c.game_id=ids.game_id) observed,
 coalesce((select jsonb_agg(distinct a.player_id) from hoop_private.predictive_shadow_alerts a where a.game_id=ids.game_id),'[]'::jsonb) players
 from (select game_id from hoop_private.predictive_observation_coverage union select game_id from hoop_private.predictive_shadow_alerts) ids
 ) g;
$$;
revoke all on function public.hoop_predictive_outcome_context() from public,anon,authenticated;
grant execute on function public.hoop_predictive_outcome_context() to service_role;
grant update,delete on hoop_private.predictive_shadow_outcomes to service_role;
create function public.hoop_predictive_outcome_ingest(p_games jsonb) returns integer language plpgsql security invoker set search_path='' as $$
declare g jsonb; gid bigint; n integer:=0;
begin
 if p_games is null or jsonb_typeof(p_games)<>'array' or jsonb_array_length(p_games)>200 then raise exception 'invalid games';end if;
 for g in select value from jsonb_array_elements(p_games) loop
 gid:=(g->>'game_id')::bigint;
 if gid is null or not (exists(select 1 from hoop_private.predictive_observation_coverage c where c.game_id=gid) or exists(select 1 from hoop_private.predictive_shadow_alerts a where a.game_id=gid)) then raise exception 'untracked game';end if;
 if jsonb_typeof(g->'outcomes') is distinct from 'array' or jsonb_array_length(g->'outcomes')>40 or (g->>'date')::date >= (now() at time zone 'America/New_York')::date then raise exception 'invalid outcomes';end if;
 delete from hoop_private.predictive_shadow_outcomes o where o.game_id=gid;
 insert into hoop_private.predictive_shadow_outcomes(game_id,player_id,final_points,verified_at,source)
 select gid,p.player_id,p.final_points,clock_timestamp(),'reconciled daily final stats' from jsonb_to_recordset(g->'outcomes') p(player_id bigint,final_points integer)
 where p.final_points>=50 or exists(select 1 from hoop_private.predictive_shadow_alerts a where a.game_id=gid and a.player_id=p.player_id);
 n:=n+1;
 end loop;
 return n;
end;$$;
revoke all on function public.hoop_predictive_outcome_ingest(jsonb) from public,anon,authenticated;
grant execute on function public.hoop_predictive_outcome_ingest(jsonb) to service_role;
