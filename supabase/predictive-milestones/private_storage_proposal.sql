-- Review-only SQL; not an applied migration. No scheduler or collector changes.
begin;
create schema hooptensity_predictive_private;
revoke all on schema hooptensity_predictive_private from public, anon, authenticated;
create table hooptensity_predictive_private.observations (
 model_version text not null check (length(model_version) between 1 and 80),
 game_id bigint not null check (game_id > 0),
 player_id bigint not null check (player_id > 0),
 observed_at timestamptz not null,
 elapsed numeric not null check (elapsed >= 0),
 points integer not null check (points >= 0),
 tier text check (tier in ('watch','high-confidence pursuit','imminent')),
 check (tier is null or points < 50),
 primary key (model_version,game_id,player_id,observed_at)
);
create index observations_retention_idx on hooptensity_predictive_private.observations(observed_at);
create table hooptensity_predictive_private.final_games (
 game_id bigint primary key check (game_id > 0),
 observed_at timestamptz not null,
 coverage text not null check (coverage in ('complete','partial')),
 players jsonb not null check (jsonb_typeof(players)='array' and jsonb_array_length(players)>0)
);
create index final_games_retention_idx on hooptensity_predictive_private.final_games(observed_at);
alter table hooptensity_predictive_private.observations enable row level security;
alter table hooptensity_predictive_private.final_games enable row level security;
revoke all on all tables in schema hooptensity_predictive_private from public, anon, authenticated;
grant usage on schema hooptensity_predictive_private to service_role;
grant select,insert,delete on all tables in schema hooptensity_predictive_private to service_role;
commit;
