create or replace function hoop_private.dispatch_excitement_shadow() returns bigint language plpgsql security invoker set search_path='' as $$
declare request bigint;
begin
 if not exists(select 1 from public.hoop_feed f cross join hoop_private.excitement_shadow_state s where f.kind='live' and s.id=1 and f.observed_at between now()-interval '30 seconds' and now() and (s.observed_at is null or f.observed_at>s.observed_at) and case when jsonb_typeof(f.payload->'rankings')='array' then jsonb_array_length(f.payload->'rankings')>0 else false end) then return null;end if;
 select net.http_post(url:='https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/excitement-shadow',headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='hoop_scheduler_anon_jwt'),'x-collector-secret',(select decrypted_secret from vault.decrypted_secrets where name='hoop_scheduler_collector_secret'),'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=10000) into request;
 return request;
end $$;
revoke all on function hoop_private.dispatch_excitement_shadow() from public,anon,authenticated;
select cron.schedule('hoop_excitement_shadow','15 seconds',$job$select hoop_private.dispatch_excitement_shadow();$job$);