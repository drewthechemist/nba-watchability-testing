-- Opt-in daily pacing; baseline trial remains unchanged.
alter table hoop_private.scheduler add column if not exists budget_pacing boolean not null default false;
create or replace function hoop_private.budget_delay(base integer,remaining integer,seconds_left double precision,critical boolean)
returns integer language sql immutable security invoker set search_path='' as $$
 select case
 when remaining<=ceil(greatest(0,seconds_left)/60)+10 then greatest(base,60,least(3600,ceil(greatest(0,seconds_left)/greatest(1,remaining-2)/5)*5)::integer)
 when critical then base
 when base=15 then greatest(base,least(60,ceil(greatest(0,seconds_left)/greatest(1,remaining-10)/5)*5)::integer)
 else base end;
$$;
revoke all on function hoop_private.budget_delay(integer,integer,double precision,boolean) from public,anon,authenticated,service_role;
create or replace function hoop_private.dispatch() returns text
language plpgsql security invoker set search_path='' as $$
declare s hoop_private.scheduler%rowtype; c public.hoop_collector%rowtype; secret text; jwt text; rid bigint; response_failed boolean; pacing_delay integer; live_payload jsonb; last_observed timestamptz; budget_remaining integer;
begin
 select * into s from hoop_private.scheduler where id=1 for update;
 if not s.enabled then return 'disabled'; end if;
 -- Hard deadline remains absolute; exhausted quota must allow the last request to finish.
 if s.expires_at<=clock_timestamp() then
   update hoop_private.scheduler set enabled=false where id=1;
   update public.hoop_collector set enabled=false where id=1;
   return 'expired';
 end if;
 select * into c from public.hoop_collector where id=1;
 if s.remaining<=0 then
   if c.lease_until>clock_timestamp() or (s.last_request is not null and s.next_dispatch+interval '20 seconds'>clock_timestamp()
       and not exists(select 1 from net._http_response where id=s.last_request)) then return 'draining'; end if;
   update hoop_private.scheduler set enabled=false where id=1;
   update public.hoop_collector set enabled=false where id=1;
   return 'exhausted';
 end if;
 if s.next_dispatch>clock_timestamp() then return 'throttled'; end if;
 -- A dispatch can be queued before the worker claims its lease. Do not overlap pending HTTP requests.
 if s.last_request is not null and s.next_dispatch+interval '20 seconds'>clock_timestamp()
    and not exists(select 1 from net._http_response where id=s.last_request) then return 'pending response'; end if;
 -- Transport errors before a collector lease is acquired also need bounded backoff.
 if s.last_request is not null then
   select (coalesce(timed_out,false) or error_msg is not null or status_code is null or status_code<200 or status_code>=300)
     into response_failed from net._http_response where id=s.last_request;
   if coalesce(response_failed,false) then
     update hoop_private.scheduler set last_request=null,next_dispatch=clock_timestamp()+interval '60 seconds' where id=1;
     return 'transport backoff';
   end if;
 end if;
 if not c.enabled or c.next_poll>clock_timestamp() or c.lease_until>clock_timestamp() or
 (c.day_utc=(now() at time zone 'UTC')::date and c.requests>=c.max_requests) then return 'not due'; end if;
 -- Use the last successful observation, not a predicted future game state.
 if s.budget_pacing and s.last_request is not null then
   select payload,observed_at into live_payload,last_observed from public.hoop_feed where kind='live';
   select case when day_utc=(now() at time zone 'UTC')::date then greatest(0,max_requests-requests) else max_requests end into budget_remaining from public.hoop_api_budget where id=1;
   if last_observed is not null and last_observed>clock_timestamp()-interval '10 minutes' then
     pacing_delay:=hoop_private.budget_delay(
       case when live_payload->>'next_poll_seconds' in ('15','60','300') then (live_payload->>'next_poll_seconds')::integer else 300 end,
       least(s.remaining,coalesce(budget_remaining,0)),
       extract(epoch from s.expires_at-clock_timestamp())::double precision,
       last_observed>clock_timestamp()-interval '45 seconds' and exists(select 1 from jsonb_array_elements(coalesce(live_payload->'rankings','[]'::jsonb)) r where r->>'critical'='true')
     );
     if last_observed+make_interval(secs=>pacing_delay)>clock_timestamp() then return 'budget paced'; end if;
   end if;
 end if;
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
