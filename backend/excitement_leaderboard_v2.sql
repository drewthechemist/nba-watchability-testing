create or replace function public.hoop_excitement_leaderboard_input()
returns jsonb language sql stable security invoker set search_path='' as $$
 with bounds as (
 select max(observed_at) cutoff,count(*) n from hoop_private.excitement_shadow_observations
 ), state as (
 select b.*,exists(select 1 from hoop_private.excitement_leaderboard_snapshots s where s.version='trajectory-leaderboard-v2' and s.archive_through>=b.cutoff) done from bounds b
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
 if p_archive_through is null or p_report is null or p_report->>'version' is distinct from 'trajectory-leaderboard-v2' or p_report->>'visibility' is distinct from 'private' or p_report->>'invalid' is distinct from '0' then return false; end if;
 if jsonb_typeof(p_report->'opportunity_metrics') is distinct from 'object' then return false; end if;
 if jsonb_typeof(p_report->'models') is distinct from 'array' then return false; end if;
 if jsonb_array_length(p_report->'models')<>3 or exists(select 1 from jsonb_array_elements(p_report->'models') m where m->>'promotion' is distinct from 'blocked' or jsonb_typeof(m->'opportunity_metrics') is distinct from 'object') then return false; end if;
 if not exists(select 1 from hoop_private.excitement_shadow_observations where observed_at=p_archive_through) then return false; end if;
 select count(*),count(distinct game_id) into n,g from hoop_private.excitement_shadow_observations where observed_at<=p_archive_through;
 if n<1 or n>20000 or p_report->>'observations' is distinct from n::text or p_report->>'games' is distinct from g::text then return false; end if;
 insert into hoop_private.excitement_leaderboard_snapshots(version,archive_through,observations,games,report)
 values('trajectory-leaderboard-v2',p_archive_through,n,g,p_report) on conflict do nothing;
 get diagnostics written=row_count;
 return written=1;
end;
$$;
revoke all on function public.hoop_excitement_leaderboard_input() from public,anon,authenticated;
revoke all on function public.hoop_excitement_leaderboard_finish(timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.hoop_excitement_leaderboard_input() to service_role;
grant execute on function public.hoop_excitement_leaderboard_finish(timestamptz,jsonb) to service_role;

create table if not exists hoop_private.excitement_leaderboard_dispatch_state (
 id integer primary key check(id=1), dispatched_at timestamptz, request_id bigint
);
alter table hoop_private.excitement_leaderboard_dispatch_state enable row level security;
revoke all on hoop_private.excitement_leaderboard_dispatch_state from public,anon,authenticated;
insert into hoop_private.excitement_leaderboard_dispatch_state(id) values(1) on conflict do nothing;
create or replace function hoop_private.dispatch_excitement_leaderboard() returns bigint language plpgsql security invoker set search_path='' as $$
declare request bigint; last_dispatch timestamptz; cutoff timestamptz; n bigint;
begin
 select dispatched_at into last_dispatch from hoop_private.excitement_leaderboard_dispatch_state where id=1 for update;
 if last_dispatch>now()-interval '4 minutes' then return null; end if;
 select max(observed_at),count(*) into cutoff,n from hoop_private.excitement_shadow_observations;
 if cutoff is null or n>20000 or exists(select 1 from hoop_private.excitement_leaderboard_snapshots where version='trajectory-leaderboard-v2' and archive_through>=cutoff) then return null; end if;
 select net.http_post(url:='https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/excitement-leaderboard',headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='hoop_scheduler_anon_jwt'),'x-collector-secret',(select decrypted_secret from vault.decrypted_secrets where name='hoop_scheduler_collector_secret'),'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=30000) into request;
 update hoop_private.excitement_leaderboard_dispatch_state set dispatched_at=now(),request_id=request where id=1;
 return request;
end $$;
revoke all on function hoop_private.dispatch_excitement_leaderboard() from public,anon,authenticated;
select cron.schedule('hoop_excitement_leaderboard','*/5 * * * *',$job$select hoop_private.dispatch_excitement_leaderboard();$job$);
