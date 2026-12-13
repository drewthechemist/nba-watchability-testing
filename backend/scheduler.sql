-- Scheduler installed inert; no cron job is created by this migration.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists hoop_private;
revoke all on schema hoop_private from public,anon,authenticated,service_role;
create table hoop_private.scheduler (
 id integer primary key check(id=1),
 enabled boolean not null default false,
 expires_at timestamptz not null default '-infinity',
 remaining integer not null default 0 check(remaining>=0),
 next_dispatch timestamptz not null default '-infinity',
 last_request bigint
);
alter table hoop_private.scheduler enable row level security;
revoke all on hoop_private.scheduler from public,anon,authenticated,service_role;
insert into hoop_private.scheduler(id) values(1);
create function hoop_private.dispatch() returns text
language plpgsql security invoker set search_path='' as $$
declare s hoop_private.scheduler%rowtype; c public.hoop_collector%rowtype; secret text; jwt text; rid bigint;
begin
 select * into s from hoop_private.scheduler where id=1 for update;
 if not s.enabled then return 'disabled'; end if;
 if s.expires_at<=clock_timestamp() or s.remaining<=0 then
   update hoop_private.scheduler set enabled=false where id=1;
   update public.hoop_collector set enabled=false where id=1;
   return 'expired or exhausted';
 end if;
 if s.next_dispatch>clock_timestamp() then return 'throttled'; end if;
 select * into c from public.hoop_collector where id=1;
 if not c.enabled or c.next_poll>clock_timestamp() or c.lease_until>clock_timestamp() or
 (c.day_utc=(now() at time zone 'UTC')::date and c.requests>=c.max_requests) then return 'not due'; end if;
 select decrypted_secret into secret from vault.decrypted_secrets where name='hoop_scheduler_collector_secret';
 select decrypted_secret into jwt from vault.decrypted_secrets where name='hoop_scheduler_anon_jwt';
 if secret is null or length(secret)<32 or jwt is null or jwt not like 'eyJ%.%.%' then return 'credentials missing'; end if;
 rid:=net.http_post(url:='https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/live-collector',body:='{}'::jsonb,
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||jwt,'x-collector-secret',secret),timeout_milliseconds:=25000);
 update hoop_private.scheduler set remaining=remaining-1,next_dispatch=clock_timestamp()+interval '15 seconds',last_request=rid where id=1;
 return 'queued';
end;
$$;
revoke all on function hoop_private.dispatch() from public,anon,authenticated,service_role;
-- Do not create a recurring job until credentials and bounded test configuration are verified.
