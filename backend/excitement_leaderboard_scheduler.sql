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
 if cutoff is null or n>20000 or exists(select 1 from hoop_private.excitement_leaderboard_snapshots where version='trajectory-leaderboard-v1' and archive_through>=cutoff) then return null; end if;
 select net.http_post(url:='https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/excitement-leaderboard',headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='hoop_scheduler_anon_jwt'),'x-collector-secret',(select decrypted_secret from vault.decrypted_secrets where name='hoop_scheduler_collector_secret'),'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=30000) into request;
 update hoop_private.excitement_leaderboard_dispatch_state set dispatched_at=now(),request_id=request where id=1;
 return request;
end $$;
revoke all on function hoop_private.dispatch_excitement_leaderboard() from public,anon,authenticated;
select cron.schedule('hoop_excitement_leaderboard','*/5 * * * *',$job$select hoop_private.dispatch_excitement_leaderboard();$job$);
