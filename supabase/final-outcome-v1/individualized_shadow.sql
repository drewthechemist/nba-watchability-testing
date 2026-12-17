begin;
create table if not exists hooptensity_predictive_private.individualized_observations(
 game_id bigint not null,player_id bigint not null,observed_at timestamptz not null,elapsed double precision not null,
 history_games integer not null,history_minutes double precision not null,history_usable boolean not null,
 baseline_tier text not null,challenger_tier text not null check(challenger_tier in ('none','watch','strong')),
 feasibility double precision not null,primary key(game_id,player_id,observed_at)
);
alter table hooptensity_predictive_private.individualized_observations enable row level security;
revoke all on hooptensity_predictive_private.individualized_observations from public,anon,authenticated;
create or replace function hooptensity_predictive_private.individual_prior(p_player bigint,p_game bigint,p_asof timestamptz)
returns table(games integer,minutes double precision,usable boolean,points_rate double precision,rebound_rate double precision,assist_rate double precision)
language sql stable set search_path to '' as $$
with candidates as (
 select f.game_id,f.observed_at,p
 from hooptensity_predictive_private.final_games f cross join lateral jsonb_array_elements(f.players) p
 where f.coverage='complete' and f.game_id<>p_game and f.observed_at<p_asof and p->>'player_id'=p_player::text
 and coalesce(p->>'minutes_played','') ~ '^[0-9]{1,2}([.][0-9]+)?$'
), eligible as (
 select (p->>'minutes_played')::float8 m,(p->>'pts')::int pts,(p->>'reb')::int reb,(p->>'ast')::int ast
 from candidates where (p->>'minutes_played')::float8 between 1 and 75
 order by observed_at desc,game_id desc limit 20
), sums as (select count(*)::int n,coalesce(sum(m),0)::float8 m,coalesce(sum(pts),0) pts,coalesce(sum(reb),0) reb,coalesce(sum(ast),0) ast from eligible)
select n,m,n>=3 and m>=60,case when n>=3 and m>=60 then (pts+120*.45)/(m+120) else .45 end,case when n>=3 and m>=60 then (reb+120*.17)/(m+120) else .17 end,case when n>=3 and m>=60 then (ast+120*.13)/(m+120) else .13 end from sums;
$$;
create or replace function hooptensity_predictive_private.individualized_tick() returns integer
language plpgsql set search_path to '' set statement_timeout to '5s' as $$
declare captured integer;
begin
 if not pg_try_advisory_xact_lock(721504,4) then return 0;end if;
 with pending as (
 select b.* from hooptensity_predictive_private.triple_double_observations b
 where b.observed_at>=now()-interval '2 minutes' and not exists(select 1 from hooptensity_predictive_private.individualized_observations c where (c.game_id,c.player_id,c.observed_at)=(b.game_id,b.player_id,b.observed_at))
 order by b.observed_at limit 500
 ), scored as (
 select b.*,h.games,h.minutes,h.usable,least(
 case when b.points>=10 then 'Infinity'::float8 else (b.points+8*h.points_rate)/(b.minutes_played+8)*b.expected_minutes/(10-b.points) end,
 case when b.rebounds>=10 then 'Infinity'::float8 else (b.rebounds+8*h.rebound_rate)/(b.minutes_played+8)*b.expected_minutes/(10-b.rebounds) end,
 case when b.assists>=10 then 'Infinity'::float8 else (b.assists+8*h.assist_rate)/(b.minutes_played+8)*b.expected_minutes/(10-b.assists) end
 ) score from pending b cross join lateral hooptensity_predictive_private.individual_prior(b.player_id,b.game_id,b.observed_at) h
 )
 insert into hooptensity_predictive_private.individualized_observations(game_id,player_id,observed_at,elapsed,history_games,history_minutes,history_usable,baseline_tier,challenger_tier,feasibility)
 select game_id,player_id,observed_at,elapsed,games,minutes,usable,tier,case when expected_minutes>=1 and score>=1.15 then 'strong' when expected_minutes>=2 and score>=.8 then 'watch' else 'none' end,score from scored on conflict do nothing;
 get diagnostics captured=row_count;return captured;
end;$$;
revoke all on function hooptensity_predictive_private.individual_prior(bigint,bigint,timestamptz),hooptensity_predictive_private.individualized_tick() from public,anon,authenticated;
commit;