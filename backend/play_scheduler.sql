-- Inert play dispatcher. Optional worker admissions still enforce the shared budget.
create table hoop_private.play_scheduler(
 id integer primary key check(id=1),enabled boolean not null default false,
 expires_at timestamptz not null default '-infinity',remaining integer not null default 0 check(remaining between 0 and 15000),
 next_dispatch timestamptz not null default '-infinity',pending_until timestamptz not null default '-infinity',last_request bigint
);
insert into hoop_private.play_scheduler(id) values(1);
alter table hoop_private.play_scheduler enable row level security;
revoke all on hoop_private.play_scheduler from public,anon,authenticated,service_role;
create function hoop_private.dispatch_play() returns text
language plpgsql security invoker set search_path='' as $$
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
$$;
revoke all on function hoop_private.dispatch_play() from public,anon,authenticated,service_role;
