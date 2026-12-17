CREATE OR REPLACE FUNCTION public.hoop_player_admit(p_token uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c public.hoop_collector%rowtype;
begin
 select * into c from public.hoop_collector where id=1 for update;
 if not found or not c.enabled or c.lease_until>clock_timestamp() or c.next_poll<=clock_timestamp()+interval '1 second' then return false; end if;
 if c.identity_observed_at is null or c.identity_observed_at<clock_timestamp()-interval '30 seconds' or jsonb_array_length(c.identity_cache)=0 then return false; end if;
 perform 1 from public.hoop_player_collector where id=1 and enabled and token=p_token and lease_until>clock_timestamp() for update;
 if not found then return false; end if;
 perform 1 from public.hoop_api_budget where id=1 and admission_profile='goat' and (day_utc<>(now() at time zone 'UTC')::date or max_requests-requests>1000) for update;
 if not found then return false; end if;
 return public.hoop_api_admit();
end;
$function$;
CREATE OR REPLACE FUNCTION hoop_private.dispatch_player()
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s hoop_private.player_scheduler%rowtype;c public.hoop_collector%rowtype;p public.hoop_player_collector%rowtype;secret text;jwt text;rid bigint;failed boolean;
begin
 select * into s from hoop_private.player_scheduler where id=1 for update;
 if not s.enabled then return 'disabled';end if;
 select * into c from public.hoop_collector where id=1;
 select * into p from public.hoop_player_collector where id=1;
 if s.expires_at<=clock_timestamp() or not c.enabled or not exists(select 1 from public.hoop_api_budget where id=1 and admission_profile='goat') then
 update hoop_private.player_scheduler set enabled=false where id=1;
 update public.hoop_player_collector set enabled=false,token=null,lease_until='-infinity',history='{}',observed_at=null where id=1;
 return 'stopped';end if;
 if s.remaining=0 then
 if p.lease_until>clock_timestamp() or (s.last_request is not null and s.next_dispatch+interval '25 seconds'>clock_timestamp() and not exists(select 1 from net._http_response where id=s.last_request)) then return 'draining';end if;
 update hoop_private.player_scheduler set enabled=false where id=1;
 update public.hoop_player_collector set enabled=false where id=1;
 return 'exhausted';end if;
 if s.next_dispatch>clock_timestamp() then return 'throttled';end if;
 if s.last_request is not null and s.next_dispatch+interval '25 seconds'>clock_timestamp() and not exists(select 1 from net._http_response where id=s.last_request) then return 'pending response';end if;
 select coalesce(timed_out,false) or error_msg is not null or status_code is null or status_code not between 200 and 299 into failed from net._http_response where id=s.last_request;
 if coalesce(failed,false) then update hoop_private.player_scheduler set last_request=null,next_dispatch=clock_timestamp()+interval '60 seconds' where id=1;return 'transport backoff';end if;
 if not p.enabled or p.next_poll>clock_timestamp() or p.lease_until>clock_timestamp() then return 'not due';end if;
 if c.lease_until>clock_timestamp() or c.next_poll<=clock_timestamp()+interval '1 second' then return 'score priority';end if;
 if c.identity_observed_at is null or c.identity_observed_at<clock_timestamp()-interval '30 seconds' or jsonb_array_length(c.identity_cache)=0 then return 'no fresh games';end if;
 if not exists(select 1 from public.hoop_api_budget where id=1 and (day_utc<>(now() at time zone 'UTC')::date or max_requests-requests>1000)) then return 'budget reserve';end if;
 select decrypted_secret into secret from vault.decrypted_secrets where name='hoop_scheduler_collector_secret';
 select decrypted_secret into jwt from vault.decrypted_secrets where name='hoop_scheduler_anon_jwt';
 if secret is null or length(secret)<32 or jwt is null or jwt not like 'eyJ%.%.%' then return 'credentials missing';end if;
 rid:=net.http_post(url:='https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/player-collector',body:='{}'::jsonb,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||jwt,'x-collector-secret',secret),timeout_milliseconds:=25000);
 update hoop_private.player_scheduler set remaining=remaining-1,next_dispatch=clock_timestamp()+interval '10 seconds',last_request=rid where id=1;
 return 'queued';
end;
$function$;
CREATE OR REPLACE FUNCTION hoop_private.dispatch_tick()
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r text;
begin
 r:=hoop_private.dispatch();
 if r='queued' then return 'score queued';end if;
 r:=hoop_private.dispatch_player();
 if r='queued' then return 'player queued';end if;
 r:=hoop_private.dispatch_play();
 if r='queued' then return 'play queued';end if;
 return 'idle';
end;
$function$;