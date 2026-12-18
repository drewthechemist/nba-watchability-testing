-- Read-only health snapshot; no provider requests, no collector dependencies.
create or replace function hoop_private.editorial_health_snapshot()
returns jsonb language sql stable security invoker set search_path to '' as $$
with live as (
 select observed_at,case when jsonb_typeof(payload->'rankings')='array' then payload->'rankings' else '[]'::jsonb end as rankings
 from public.hoop_feed where kind='live'
), state as (
 select observed_at,jsonb_array_length(rankings) as games,
 extract(epoch from now()-observed_at) as age from live
), alerts as (
 select count(*) filter(where stage='watch' and last_seen>=now()-interval '45 seconds') as fresh_watches,
 count(*) filter(where stage='achieved') as achievements,
 max(last_seen) as latest_alert
 from hoop_private.milestone_alerts where last_seen>=now()-interval '36 hours'
)
select jsonb_build_object(
 'checked_at',now(),
 'feed_status',case when not exists(select 1 from state) then 'missing'
 when (select age from state)<0 then 'invalid_timestamp'
 when (select games from state)=0 then 'no_ranked_games'
 when (select age from state)>45 then 'critical'
 when (select age from state)>30 then 'warning' else 'ok' end,
 'ranked_games',coalesce((select games from state),0),
 'feed_age_seconds',(select round(age::numeric,1) from state),
 'fresh_watches',fresh_watches,'recent_achievements',achievements,'latest_alert',latest_alert,
 'publication_count',(select count(*) from hoop_private.editorial_published),
 'duplicate_publication_ids',(select count(*)-count(distinct draft_id) from hoop_private.editorial_published)
) from alerts;
$$;
revoke all on function hoop_private.editorial_health_snapshot() from public,anon,authenticated;
grant execute on function hoop_private.editorial_health_snapshot() to service_role;
