begin;
create table if not exists hooptensity_predictive_private.final_queue(
 game_id bigint primary key check(game_id>0), next_attempt timestamptz not null default now(), attempts integer not null default 0,
 token uuid, lease_until timestamptz, final_game jsonb, state text not null default 'pending' check(state in ('pending','complete','exhausted'))
);
alter table hooptensity_predictive_private.final_queue enable row level security;
revoke all on hooptensity_predictive_private.final_queue from public,anon,authenticated;
grant usage on schema hooptensity_predictive_private to service_role;
grant select,insert,update on hooptensity_predictive_private.final_queue,hooptensity_predictive_private.final_games to service_role;
grant select on hooptensity_predictive_private.observations,hooptensity_predictive_private.triple_double_observations to service_role;
create or replace function public.hoop_research_final_claim() returns jsonb language plpgsql set search_path to '' as $$
declare q hooptensity_predictive_private.final_queue%rowtype;
begin
 if not pg_try_advisory_xact_lock(721504,3) then return null; end if;
 if exists(select 1 from public.hoop_feed where kind='live' and observed_at>now()-interval '5 minutes' and jsonb_array_length(payload->'rankings')>0) then return null; end if;
 insert into hooptensity_predictive_private.final_queue(game_id)
 select game_id from (select game_id,max(observed_at) last_seen from (select game_id,observed_at from hooptensity_predictive_private.observations union all select game_id,observed_at from hooptensity_predictive_private.triple_double_observations) o group by game_id) g
 where last_seen<now()-interval '45 minutes' and not exists(select 1 from hooptensity_predictive_private.final_games f where f.game_id=g.game_id and f.coverage='complete') on conflict do nothing;
 if exists(select 1 from hooptensity_predictive_private.final_queue where lease_until>now()) then return null; end if;
 select * into q from hooptensity_predictive_private.final_queue where state='pending' and attempts<12 and next_attempt<=now() and (lease_until is null or lease_until<=now()) order by next_attempt,game_id limit 1 for update skip locked;
 if not found then return null; end if;
 update hooptensity_predictive_private.final_queue set token=gen_random_uuid(),lease_until=clock_timestamp()+interval '60 seconds' where game_id=q.game_id returning * into q;
 return jsonb_build_object('game_id',q.game_id,'token',q.token,'final_game',q.final_game);
end;$$;
create or replace function public.hoop_research_final_stage(p_token uuid,p_game_id bigint,p_final jsonb) returns boolean language plpgsql set search_path to '' as $$
begin
 if jsonb_typeof(p_final) is distinct from 'object' or p_final->>'id' is distinct from p_game_id::text or coalesce(p_final->>'status','') !~* '^final(/[0-9]*ot)?$' or coalesce(p_final->>'period','') !~ '^[4-9][0-9]?$' or coalesce(p_final->'home_team'->>'id','') !~ '^[1-9][0-9]{0,8}$' or coalesce(p_final->'visitor_team'->>'id','') !~ '^[1-9][0-9]{0,8}$' or p_final->'home_team'->>'id'=p_final->'visitor_team'->>'id' or coalesce(p_final->>'home_team_score','') !~ '^[0-9]{1,3}$' or coalesce(p_final->>'visitor_team_score','') !~ '^[0-9]{1,3}$' or p_final->>'home_team_score'=p_final->>'visitor_team_score' then return false; end if;
 update hooptensity_predictive_private.final_queue set final_game=p_final,token=null,lease_until=null,next_attempt=now()+interval '5 seconds' where game_id=p_game_id and token=p_token and lease_until>now() and state='pending';
 return found;
end;$$;
create or replace function public.hoop_research_final_finish(p_token uuid,p_game_id bigint,p_status text,p_players jsonb) returns boolean language plpgsql set search_path to '' as $$
declare q hooptensity_predictive_private.final_queue%rowtype; h text; a text; hs integer; aws integer; n integer;
begin
 select * into q from hooptensity_predictive_private.final_queue where game_id=p_game_id and token=p_token and lease_until>now() and state='pending' for update;
 if not found then return false; end if;
 if p_status='complete' then
 if q.final_game is null or jsonb_typeof(p_players) is distinct from 'array' then return false; end if;
 n:=jsonb_array_length(p_players);if n<10 or n>100 then return false; end if;
 h:=q.final_game->'home_team'->>'id';a:=q.final_game->'visitor_team'->>'id';
 if exists(select 1 from jsonb_array_elements(p_players) v where coalesce(v->>'player_id','') !~ '^[1-9][0-9]{0,14}$' or coalesce(v->>'team_id','') not in(h,a) or coalesce(v->>'pts','') !~ '^[0-9]{1,3}$' or coalesce(v->>'reb','') !~ '^[0-9]{1,3}$' or coalesce(v->>'ast','') !~ '^[0-9]{1,3}$' or coalesce(v->>'stl','') !~ '^[0-9]{1,3}$' or coalesce(v->>'blk','') !~ '^[0-9]{1,3}$') then return false; end if;
 if (select count(distinct v->>'player_id') from jsonb_array_elements(p_players) v)<>n then return false; end if;
 select sum((v->>'pts')::int) filter(where v->>'team_id'=h),sum((v->>'pts')::int) filter(where v->>'team_id'=a) into hs,aws from jsonb_array_elements(p_players) v;
 if hs is distinct from (q.final_game->>'home_team_score')::int or aws is distinct from (q.final_game->>'visitor_team_score')::int or (select count(*) from jsonb_array_elements(p_players) v where v->>'team_id'=h)<5 or (select count(*) from jsonb_array_elements(p_players) v where v->>'team_id'=a)<5 then return false; end if;
 insert into hooptensity_predictive_private.final_games(game_id,observed_at,coverage,players) values(p_game_id,now(),'complete',p_players) on conflict(game_id) do update set observed_at=excluded.observed_at,coverage=excluded.coverage,players=excluded.players where hooptensity_predictive_private.final_games.coverage<>'complete';
 update hooptensity_predictive_private.final_queue set state='complete',token=null,lease_until=null where game_id=p_game_id;
 elsif p_status in ('deferred','retry','not_final') then
 update hooptensity_predictive_private.final_queue set token=null,lease_until=null,attempts=attempts+case when p_status='deferred' then 0 else 1 end,state=case when attempts+case when p_status='deferred' then 0 else 1 end>=12 then 'exhausted' else 'pending' end,next_attempt=now()+case when p_status='deferred' then interval '1 minute' when p_status='not_final' then interval '30 minutes' else interval '10 minutes' end,final_game=case when p_status='retry' then null else final_game end where game_id=p_game_id;
 else return false; end if;
 return true;
end;$$;
revoke all on function public.hoop_research_final_claim(),public.hoop_research_final_stage(uuid,bigint,jsonb),public.hoop_research_final_finish(uuid,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.hoop_research_final_claim(),public.hoop_research_final_stage(uuid,bigint,jsonb),public.hoop_research_final_finish(uuid,bigint,text,jsonb) to service_role;
commit;