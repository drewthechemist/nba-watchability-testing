create or replace function public.hoop_excitement_leaderboard_input()
returns jsonb language sql stable security invoker set search_path='' as $$
 with bounds as (
 select max(observed_at) cutoff,count(*) n from hoop_private.excitement_shadow_observations
 ), state as (
 select b.*,exists(select 1 from hoop_private.excitement_leaderboard_snapshots s where s.version='trajectory-leaderboard-v1' and s.archive_through>=b.cutoff) done from bounds b
 )
 select case when cutoff is null or done then jsonb_build_object('status','idle')
 when n>20000 then jsonb_build_object('status','capacity')
 else jsonb_build_object('status','ready','archive_through',cutoff,'count',n,'rows',(
 select jsonb_agg(jsonb_build_object('game_id',o.game_id,'at',extract(epoch from o.observed_at)::double precision,'elapsed',o.elapsed,'rating',o.rating,'home',o.home,'away',o.away,'period',o.period,'paused',o.paused) order by o.observed_at,o.game_id)
 from hoop_private.excitement_shadow_observations o where o.observed_at<=state.cutoff
 )) end from state;
$$;
create or replace function public.hoop_excitement_leaderboard_finish(p_archive_through timestamptz,p_report jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer; g integer; written integer;
begin
 if p_archive_through is null or p_report is null or p_report->>'version' is distinct from 'trajectory-leaderboard-v1' or p_report->>'visibility' is distinct from 'private' or p_report->>'invalid' is distinct from '0' then return false; end if;
 if jsonb_typeof(p_report->'models') is distinct from 'array' then return false; end if;
 if jsonb_array_length(p_report->'models')<>3 or exists(select 1 from jsonb_array_elements(p_report->'models') m where m->>'promotion' is distinct from 'blocked') then return false; end if;
 if not exists(select 1 from hoop_private.excitement_shadow_observations where observed_at=p_archive_through) then return false; end if;
 select count(*),count(distinct game_id) into n,g from hoop_private.excitement_shadow_observations where observed_at<=p_archive_through;
 if n<1 or n>20000 or p_report->>'observations' is distinct from n::text or p_report->>'games' is distinct from g::text then return false; end if;
 insert into hoop_private.excitement_leaderboard_snapshots(version,archive_through,observations,games,report)
 values('trajectory-leaderboard-v1',p_archive_through,n,g,p_report) on conflict do nothing;
 get diagnostics written=row_count;
 return written=1;
end;
$$;
revoke all on function public.hoop_excitement_leaderboard_input() from public,anon,authenticated;
revoke all on function public.hoop_excitement_leaderboard_finish(timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.hoop_excitement_leaderboard_input() to service_role;
grant execute on function public.hoop_excitement_leaderboard_finish(timestamptz,jsonb) to service_role;
