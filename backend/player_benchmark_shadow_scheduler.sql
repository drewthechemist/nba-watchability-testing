create or replace function hoop_private.dispatch_player_benchmark_shadow() returns bigint language plpgsql security invoker set search_path='' as $$
declare request bigint;
begin
 if not exists(select 1 from hoop_private.player_benchmark_snapshots where as_of=((now() at time zone 'America/New_York')-interval '5 hours')::date) or not exists(select 1 from public.hoop_feed where kind='live' and observed_at between now()-interval '30 seconds' and now() and jsonb_typeof(payload->'rankings')='array' and jsonb_array_length(payload->'rankings')>0) then return null;end if;
 select net.http_post(url:='https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/player-benchmark-shadow',headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='hoop_scheduler_anon_jwt'),'x-collector-secret',(select decrypted_secret from vault.decrypted_secrets where name='hoop_scheduler_collector_secret'),'Content-Type','application/json'),body:='{"mode":"sample"}'::jsonb,timeout_milliseconds:=15000) into request;
 return request;
end $$;
revoke all on function hoop_private.dispatch_player_benchmark_shadow() from public,anon,authenticated;
select cron.schedule('hoop_player_benchmark_shadow','* * * * *',$job$select hoop_private.dispatch_player_benchmark_shadow();$job$);