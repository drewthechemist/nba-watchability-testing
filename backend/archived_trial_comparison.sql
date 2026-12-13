-- Read-only archived baseline comparison. Fixed verified trial windows, independent of current scheduler.
with trials(name,started,ended,dispatches) as (values
 ('Baseline','2026-12-13 20:43:36.21982+00'::timestamptz,'2026-12-13 21:08:36.21982+00'::timestamptz,60),
 ('Cadence correction','2026-12-13 21:32:46.389103+00'::timestamptz,'2026-12-13 21:57:46.389103+00'::timestamptz,60)
), samples as (
 select t.name,o.observed_at,o.received_at,o.rankings,extract(epoch from o.observed_at-lag(o.observed_at) over(partition by t.name order by o.observed_at)) gap
 from trials t join public.hoop_live_observations o on o.observed_at>=t.started and o.observed_at<t.ended
), stats as (
 select name,count(*) captured,count(*) filter(where jsonb_array_length(rankings)>0) active_samples,
 count(*) filter(where jsonb_array_length(rankings)>=2) overlap_samples,
 count(*) filter(where exists(select 1 from jsonb_array_elements(rankings) r where r->>'critical'='true')) critical_samples,
 avg(gap) mean_gap,max(gap) max_gap,percentile_cont(.95) within group(order by gap) p95_gap,
 count(*) filter(where gap>30) gaps_over_30,count(*) filter(where gap>45) gaps_over_45,
 max(extract(epoch from received_at-observed_at)) max_database_delay
 from samples group by name
)
select t.name,t.dispatches,coalesce(s.captured,0) captured,
 round(100.0*coalesce(s.captured,0)/t.dispatches,2) capture_pct,
 s.active_samples,s.overlap_samples,s.critical_samples,round(s.mean_gap,3) mean_gap_seconds,
 round(s.max_gap,3) max_gap_seconds,round(s.p95_gap::numeric,3) p95_gap_seconds,s.gaps_over_30,s.gaps_over_45,s.max_database_delay,
 case when coalesce(s.captured,0)<t.dispatches*.95 then 'FAIL'
 when s.max_gap is null then 'INCONCLUSIVE' when s.max_gap>30 then 'FAIL' else 'PASS' end capture_and_gap_gate,
 case when s.mean_gap is null then 'INCONCLUSIVE' when s.mean_gap<=17 then 'PASS' else 'FAIL' end cadence_target,
 case when coalesce(s.critical_samples,0)=0 then 'INCONCLUSIVE' else 'OBSERVED - calibration required' end clutch_evidence
from trials t left join stats s using(name) order by t.started;
