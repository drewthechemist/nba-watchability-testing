create table if not exists hoop_private.player_forecast_game_ledger (
 version text not null check(version='player-game-ledger-v1'),
 game_id bigint not null check(game_id>0),
 game_date date not null,
 record jsonb not null,
 created_at timestamptz not null default now(),
 primary key(version,game_id),
 check(record->>'version'=version and (record->>'game_id')::bigint=game_id and (record->>'game_date')::date=game_date and record->>'visibility'='private' and record->>'promotion'='blocked')
);
alter table hoop_private.player_forecast_game_ledger enable row level security;
revoke all on hoop_private.player_forecast_game_ledger from public,anon,authenticated;
grant select,insert on hoop_private.player_forecast_game_ledger to service_role;
create or replace view hoop_private.player_forecast_cumulative_leaderboard with(security_invoker=true) as
select l.version,m->>'strategy' strategy,count(*) games,count(*) filter(where (m->>'resolved')::int>0) resolved_games,
sum((m->>'forecasts')::int) forecasts,sum((m->>'resolved')::int) resolved,sum((m->>'hits')::int) hits,sum((m->>'misses')::int) misses,
sum((m->>'hits')::numeric)/nullif(sum((m->>'resolved')::numeric),0) as "precision",
sum((m->>'eligible')::int) eligible,sum((m->>'detected')::int) detected,
sum((m->>'detected')::numeric)/nullif(sum((m->>'eligible')::numeric),0) recall,
sum((m->>'absolute_error_sum')::numeric)/nullif(sum((m->>'resolved')::numeric),0) mean_absolute_error,
sum((m->>'lead_samples')::int) lead_samples,
sum((m->>'lead_seconds_sum')::numeric)/nullif(sum((m->>'lead_samples')::numeric),0) mean_observed_wall_lead_seconds,
'blocked'::text promotion
from hoop_private.player_forecast_game_ledger l cross join lateral jsonb_array_elements(l.record->'models') m
group by l.version,m->>'strategy';
revoke all on hoop_private.player_forecast_cumulative_leaderboard from public,anon,authenticated;
grant select on hoop_private.player_forecast_cumulative_leaderboard to service_role;