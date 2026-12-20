create or replace view hoop_private.excitement_shadow_performance with (security_invoker=true) as
with signals as (
 select p.game_id,p.observed_at,p.model,s.value->>'signal' as signal,s.value->>'model' as signal_model
 from hoop_private.excitement_shadow_predictions p cross join lateral jsonb_array_elements(p.prediction->'signals') s
)
select s.signal,s.signal_model,count(*) as predictions,count(distinct s.game_id) as games,
 count(*) filter(where o.status='hit') as hits,count(*) filter(where o.status='miss') as misses,
 count(*) filter(where o.status='censored') as censored,count(*) filter(where o.status is null) as pending,
 round(count(*) filter(where o.status='hit')::numeric/nullif(count(*) filter(where o.status in ('hit','miss')),0),4) as observed_precision,
 round(avg(o.lead_seconds) filter(where o.status='hit'),1) as mean_game_clock_lead_seconds
from signals s left join hoop_private.excitement_shadow_outcomes o on (o.game_id,o.observed_at,o.model,o.signal)=(s.game_id,s.observed_at,s.model,s.signal)
group by s.signal,s.signal_model;
revoke all on hoop_private.excitement_shadow_performance from public,anon,authenticated;
grant select on hoop_private.excitement_shadow_performance to service_role;
select cron.schedule('hoop_excitement_reconcile','* * * * *',$job$select hoop_private.reconcile_excitement_shadow();$job$);