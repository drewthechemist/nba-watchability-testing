CREATE OR REPLACE FUNCTION public.hoop_play_admit(p_token uuid, p_game_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c public.hoop_collector%rowtype;p public.hoop_player_collector%rowtype;
 a public.hoop_play_collector%rowtype;b public.hoop_api_budget%rowtype;
 n timestamptz; horizon integer; available integer;
begin
 select * into c from public.hoop_collector where id=1 for update;
 if not found or not c.enabled or c.lease_until>clock_timestamp() or c.next_poll<=clock_timestamp()+interval '1 second' then return false;end if;
 if c.identity_observed_at is null or c.identity_observed_at not between clock_timestamp()-interval '30 seconds' and clock_timestamp() then return false;end if;
 if p_game_id is null or p_game_id<=0 or not exists(select 1 from jsonb_array_elements(c.identity_cache) g where g->>'id'=p_game_id::text) then return false;end if;
 select * into p from public.hoop_player_collector where id=1 for update;
 if not found or (p.enabled and (p.lease_until>clock_timestamp() or p.next_poll<=clock_timestamp()+interval '1 second')) then return false;end if;
 select * into a from public.hoop_play_collector where id=1 for update;
 if not found or not a.enabled or a.token is distinct from p_token or p_token is null or a.lease_until<=clock_timestamp() or a.expires_at<=clock_timestamp() or a.remaining<=0 then return false;end if;
 select * into b from public.hoop_api_budget where id=1 for update;
 if not found or b.admission_profile<>'goat' then return false;end if;
 n:=clock_timestamp();
 -- Conservative full UTC-day remainder: no optional worker can shorten the core horizon.
 horizon:=ceil(extract(epoch from ((date_trunc('day',n at time zone 'UTC')+interval '1 day') at time zone 'UTC')-n))::integer;
 available:=case when b.day_utc=(n at time zone 'UTC')::date then greatest(0,b.max_requests-b.requests) else b.max_requests end;
 if public.hoop_play_allowance(available,horizon)<=0 then return false;end if;
 if not public.hoop_api_admit() then return false;end if;
 update public.hoop_play_collector set remaining=remaining-1 where id=1;
 return true;
end;
$function$
;
CREATE OR REPLACE FUNCTION hoop_private.dispatch_play()
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s hoop_private.play_scheduler%rowtype;c public.hoop_collector%rowtype;p public.hoop_player_collector%rowtype;a public.hoop_play_collector%rowtype;secret text;jwt text;rid bigint;failed boolean;
begin
 select * into s from hoop_private.play_scheduler where id=1 for update;
 if not s.enabled then return 'disabled';end if;
 select * into c from public.hoop_collector where id=1;
 select * into p from public.hoop_player_collector where id=1;
 select * into a from public.hoop_play_collector where id=1;
 if s.expires_at<=clock_timestamp() or a.expires_at<=clock_timestamp() or not c.enabled or not a.enabled or not exists(select 1 from public.hoop_api_budget where id=1 and admission_profile='goat') then
 update hoop_private.play_scheduler set enabled=false where id=1;
 update public.hoop_play_collector set enabled=false,token=null,lease_until='-infinity',history='{}' where id=1;
 return 'stopped';end if;
 if s.remaining=0 or a.remaining=0 then
 if a.lease_until>clock_timestamp() or (s.last_request is not null and s.pending_until>clock_timestamp() and not exists(select 1 from net._http_response where id=s.last_request)) then return 'draining';end if;
 update hoop_private.play_scheduler set enabled=false where id=1;
 update public.hoop_play_collector set enabled=false,history='{}' where id=1;
 return 'exhausted';end if;
 if s.next_dispatch>clock_timestamp() then return 'throttled';end if;
 if s.last_request is not null and s.pending_until>clock_timestamp() and not exists(select 1 from net._http_response where id=s.last_request) then return 'pending response';end if;
 select coalesce(timed_out,false) or error_msg is not null or status_code is null or status_code not between 200 and 299 into failed from net._http_response where id=s.last_request;
 if coalesce(failed,false) then update hoop_private.play_scheduler set last_request=null,next_dispatch=clock_timestamp()+interval '60 seconds' where id=1;return 'transport backoff';end if;
 if a.next_poll>clock_timestamp() or a.lease_until>clock_timestamp() then return 'not due';end if;
 if c.lease_until>clock_timestamp() or c.next_poll<=clock_timestamp()+interval '1 second' then return 'score priority';end if;
 if p.enabled and (p.lease_until>clock_timestamp() or p.next_poll<=clock_timestamp()+interval '1 second') then return 'player priority';end if;
 if c.identity_observed_at is null or c.identity_observed_at not between clock_timestamp()-interval '30 seconds' and clock_timestamp() or jsonb_array_length(c.identity_cache)=0 then return 'no fresh games';end if;
 if not exists(select 1 from public.hoop_api_budget b where id=1 and public.hoop_play_allowance(case when b.day_utc=(now() at time zone 'UTC')::date then greatest(0,b.max_requests-b.requests) else b.max_requests end,ceil(extract(epoch from ((date_trunc('day',clock_timestamp() at time zone 'UTC')+interval '1 day') at time zone 'UTC')-clock_timestamp()))::integer)>0) then return 'budget reserve';end if;
 select decrypted_secret into secret from vault.decrypted_secrets where name='hoop_scheduler_collector_secret';
 select decrypted_secret into jwt from vault.decrypted_secrets where name='hoop_scheduler_anon_jwt';
 if secret is null or length(secret)<32 or jwt is null or jwt not like 'eyJ%.%.%' then return 'credentials missing';end if;
 rid:=net.http_post(url:='https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/play-collector',body:='{}'::jsonb,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||jwt,'x-collector-secret',secret),timeout_milliseconds:=25000);
 update hoop_private.play_scheduler set remaining=remaining-1,next_dispatch=clock_timestamp()+interval '5 seconds',pending_until=clock_timestamp()+interval '35 seconds',last_request=rid where id=1;
 return 'queued';
end;
$function$
;