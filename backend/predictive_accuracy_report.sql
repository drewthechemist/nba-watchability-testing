create table hoop_private.predictive_final_coverage (
 game_id bigint primary key check(game_id>0),
 verified_at timestamptz not null,
 player_count integer not null check(player_count between 10 and 40),
 missing_alerted_count integer not null check(missing_alerted_count between 0 and 40)
);
alter table hoop_private.predictive_final_coverage enable row level security;
revoke all on hoop_private.predictive_final_coverage from public,anon,authenticated;
grant select,insert,update on hoop_private.predictive_final_coverage to service_role;
create or replace function public.hoop_predictive_outcome_ingest(p_games jsonb) returns integer language plpgsql security invoker set search_path='' as $$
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
 insert into hoop_private.predictive_final_coverage values(gid,clock_timestamp(),(g->>'player_count')::integer,jsonb_array_length(g->'missing_alerted_players'))
 on conflict(game_id) do update set verified_at=excluded.verified_at,player_count=excluded.player_count,missing_alerted_count=excluded.missing_alerted_count;
 n:=n+1;
 end loop;
 return n;
end;$$;
create function hoop_private.predictive_accuracy_report() returns jsonb language sql stable security invoker set search_path='' as $$
 with policies(policy) as (values ('baseline'),('persistent')),
 achieved as (select o.game_id,o.player_id from hoop_private.predictive_shadow_outcomes o join hoop_private.predictive_observation_coverage c using(game_id) join hoop_private.predictive_final_coverage f using(game_id) where o.final_points>=50),
 counts as (select p.policy,count(a.player_id) alerts,count(o.player_id) resolved,count(*) filter(where o.final_points>=50) hits,count(*) filter(where o.final_points<50) false_alerts,count(*) filter(where a.player_id is not null and o.player_id is null) unresolved from policies p left join hoop_private.predictive_shadow_alerts a on a.policy=p.policy left join hoop_private.predictive_shadow_outcomes o on o.game_id=a.game_id and o.player_id=a.player_id and o.verified_at>=a.first_observed_at group by p.policy),
 scored as (select c.*, (select count(*) from achieved x where exists(select 1 from hoop_private.predictive_shadow_alerts a join hoop_private.predictive_shadow_outcomes o on o.game_id=a.game_id and o.player_id=a.player_id where a.policy=c.policy and a.game_id=x.game_id and a.player_id=x.player_id and a.first_observed_at<=o.verified_at)) cohort_hits from counts c)
 select jsonb_build_object('observed_games',(select count(*) from hoop_private.predictive_observation_coverage),'verified_observed_games',(select count(*) from hoop_private.predictive_observation_coverage c join hoop_private.predictive_final_coverage f using(game_id)),'observed_achievements',(select count(*) from achieved),'policies',(select jsonb_agg(to_jsonb(s)||jsonb_build_object('precision',round(hits::numeric/nullif(resolved,0),4),'observed_cohort_recall',round(cohort_hits::numeric/nullif((select count(*) from achieved),0),4),'missed_observed_milestones',(select count(*) from achieved)-cohort_hits) order by policy) from scored s));
$$;
revoke all on function hoop_private.predictive_accuracy_report() from public,anon,authenticated;
grant execute on function hoop_private.predictive_accuracy_report() to service_role;
