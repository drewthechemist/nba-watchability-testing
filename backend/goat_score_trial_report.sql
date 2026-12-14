-- Operator-only aggregate report for most recent bounded trial.
with trial_window as (
 select expires_at-interval '20 minutes' as started,expires_at,remaining,enabled from hoop_private.scheduler where id=1
), samples as (
 select o.*,extract(epoch from observed_at-lag(observed_at) over(order by observed_at)) as gap
  ,lag(jsonb_array_length(rankings)>0) over(order by observed_at) as previous_active
 from public.hoop_live_observations o cross join trial_window w
 where o.observed_at between w.started and w.expires_at
), stats as (
 select count(*) as captured,count(*) filter(where jsonb_array_length(rankings)>0) as active_samples,
 count(*) filter(where jsonb_array_length(rankings)>=2) as overlapping_samples,
 max(gap) as max_gap_seconds,avg(gap) as mean_gap_seconds,
 max(gap) filter(where previous_active and jsonb_array_length(rankings)>0) as max_adjacent_active_gap_seconds,
 max(extract(epoch from received_at-observed_at)) as max_database_delay_seconds,
 min(observed_at) as first_observation,max(observed_at) as last_observation
 from samples
)
select w.*,120-w.remaining as queued_dispatches,s.*,
 round(100.0*s.captured/nullif(120-w.remaining,0),2) as capture_pct,
 (select enabled from public.hoop_collector where id=1) as collector_enabled,
 (select remaining from public.hoop_observation_control where id=1) as archive_remaining
from trial_window w cross join stats s;
