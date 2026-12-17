begin;
create or replace function hooptensity_predictive_private.milestone_report()
returns table(model text,threshold text,observed_pairs bigint,matched_pairs bigint,unresolved_pairs bigint,true_positive bigint,false_positive bigint,false_negative bigint,true_negative bigint,unresolved_alerts bigint,precision_pct numeric,recall_pct numeric,coverage_pct numeric,lead_samples bigint,median_observed_lead_minutes numeric)
language sql stable set search_path to '' set statement_timeout to '10s' as $$
with observations as (
 select model_version model,'50 points'::text threshold,game_id,player_id,
 bool_or(tier is not null and points<50) alerted,
 min(elapsed) filter(where tier is not null and points<50)::float8 first_alert,
 min(elapsed) filter(where points>=50)::float8 first_hit
 from hooptensity_predictive_private.observations group by 1,2,3,4
 union all
 select 'triple-double-opportunity-v1','watch or strong',game_id,player_id,
 bool_or(tier in ('watch','strong')),min(elapsed) filter(where tier in ('watch','strong')),null::float8
 from hooptensity_predictive_private.triple_double_observations group by 3,4
 union all
 select 'triple-double-opportunity-v1','strong only',game_id,player_id,
 bool_or(tier='strong'),min(elapsed) filter(where tier='strong'),null::float8
 from hooptensity_predictive_private.triple_double_observations group by 3,4
), finals as (
 select game_id,(p->>'player_id')::bigint player_id,(p->>'pts')::int pts,(p->>'reb')::int reb,(p->>'ast')::int ast
 from hooptensity_predictive_private.final_games cross join lateral jsonb_array_elements(players) p
 where coverage='complete' and coalesce(p->>'player_id','') ~ '^[1-9][0-9]{0,14}$' and coalesce(p->>'pts','') ~ '^[0-9]{1,3}$'
), matched as (
 select o.*,case when f.player_id is null then null when o.threshold='50 points' then f.pts>=50 when f.reb is null or f.ast is null then null else f.pts>=10 and f.reb>=10 and f.ast>=10 end achieved
 from observations o left join finals f using(game_id,player_id)
), counts as (
 select m.model,m.threshold,count(*) n,count(achieved) matched,count(*) filter(where achieved is null) unresolved,
 count(*) filter(where alerted and achieved) tp,count(*) filter(where alerted and not achieved) fp,count(*) filter(where not alerted and achieved) fn,count(*) filter(where not alerted and not achieved) tn,
 count(*) filter(where alerted and achieved is null) ua,count(*) filter(where alerted and achieved and first_hit>=first_alert) leads,
 percentile_cont(.5) within group(order by first_hit-first_alert) filter(where alerted and achieved and first_hit>=first_alert) median_lead
 from matched m group by 1,2
)
select c.model,c.threshold,n,matched,unresolved,tp,fp,fn,tn,ua,round(100.0*tp/nullif(tp+fp,0),2),round(100.0*tp/nullif(tp+fn,0),2),round(100.0*matched/nullif(n,0),2),leads,round(median_lead::numeric,2) from counts c order by 1,2;
$$;
revoke all on function hooptensity_predictive_private.milestone_report() from public,anon,authenticated;
commit;