-- Operator query, compatible with hosted baseline. No secrets, tokens or raw payloads.
select clock_timestamp() as checked_at,
 c.enabled as collector_enabled,s.enabled as scheduler_enabled,
 c.lease_until>clock_timestamp() as worker_active,
 c.failures as consecutive_collector_failures,
 case when b.day_utc=(now() at time zone 'UTC')::date then b.requests else 0 end as admissions_today,
 b.max_requests as daily_limit,
 b.max_requests-case when b.day_utc=(now() at time zone 'UTC')::date then b.requests else 0 end as remaining_today,
 s.remaining as remaining_dispatches,
 case when s.enabled then s.expires_at end as scheduler_deadline,
 a.enabled and a.expires_at>clock_timestamp() and a.remaining>0 as archive_active,
 f.observed_at as last_live_publication,
 round(extract(epoch from clock_timestamp()-f.observed_at)::numeric,1) as live_feed_age_seconds,
 f.payload->>'model' as live_model,
 case when jsonb_typeof(f.payload->'rankings')='array' then jsonb_array_length(f.payload->'rankings') else 0 end as ranked_games,
 case when not c.enabled and not s.enabled then 'standby'
 when c.enabled<>s.enabled then 'control mismatch'
 when s.expires_at<=clock_timestamp() then 'deadline reached'
 when c.failures>0 then 'collector backoff'
 when f.observed_at is null then 'no published feed'
 when f.observed_at<clock_timestamp()-interval '6 minutes' then 'check stale feed'
 else 'operating; verify cadence against game state' end as health
from public.hoop_collector c cross join hoop_private.scheduler s cross join public.hoop_api_budget b cross join public.hoop_observation_control a
left join public.hoop_feed f on f.kind='live'
where c.id=1 and s.id=1 and b.id=1 and a.id=1;
