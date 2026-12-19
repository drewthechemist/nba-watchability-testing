-- Monitor archive coverage independently of live model scoring.
create table if not exists hoop_private.research_archive_health(
 checked_at timestamptz primary key, snapshot jsonb not null);
alter table hoop_private.research_archive_health enable row level security;
revoke all on hoop_private.research_archive_health from public,anon,authenticated;
grant select on hoop_private.research_archive_health to service_role;
create or replace function hoop_private.research_archive_snapshot() returns jsonb
language sql stable security invoker set search_path='' as $$
 with feed as (select observed_at,payload from public.hoop_feed where kind='live'),
 active as (select (g->>'game_id')::bigint as id,g from feed cross join lateral jsonb_array_elements(case when jsonb_typeof(payload->'rankings')='array' then payload->'rankings' else '[]'::jsonb end) g where coalesce(g->>'game_id','') ~ '^[0-9]{1,15}$' and coalesce(g->>'paused','false')<>'true' and observed_at between now()-interval '45 seconds' and now()+interval '5 seconds'),
 coverage as (select id,exists(select 1 from hoop_private.research_game_samples s where s.game_id=a.id and s.ranking=a.g) as game_captured,exists(select 1 from hoop_private.research_player_samples s where s.game_id=a.id and s.observed_at between now()-interval '90 seconds' and now()+interval '5 seconds') as player_captured from active a)
 select jsonb_build_object('checked_at',now(),'status',case when count(*)=0 then 'not_assessed' when bool_and(game_captured and player_captured) then 'healthy' else 'partial' end,'active_games',count(*),'game_captured',count(*) filter(where game_captured),'player_captured',count(*) filter(where player_captured),'missing_game_ids',coalesce(jsonb_agg(id) filter(where not game_captured),'[]'::jsonb),'missing_player_ids',coalesce(jsonb_agg(id) filter(where not player_captured),'[]'::jsonb),'game_rows_24h',(select count(*) from hoop_private.research_game_samples where observed_at>=now()-interval '24 hours'),'player_rows_24h',(select count(*) from hoop_private.research_player_samples where observed_at>=now()-interval '24 hours'),'archive_bytes',pg_total_relation_size('hoop_private.research_game_samples'::regclass)+pg_total_relation_size('hoop_private.research_player_samples'::regclass)) from coverage;
$$;
create or replace function hoop_private.research_archive_tick() returns void language plpgsql security invoker set search_path='' as $$
begin
 insert into hoop_private.research_archive_health values(now(),hoop_private.research_archive_snapshot()) on conflict do nothing;
 delete from hoop_private.research_archive_health where checked_at<now()-interval '7 days';
end $$;
revoke execute on function hoop_private.research_archive_snapshot(),hoop_private.research_archive_tick() from public,anon,authenticated;
grant execute on function hoop_private.research_archive_snapshot() to service_role;
select cron.schedule('hoop_research_archive_health','*/5 * * * *',$job$select hoop_private.research_archive_tick();$job$);
