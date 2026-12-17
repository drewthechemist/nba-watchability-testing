begin;
create table if not exists hoop_private.final_dispatch_control(id integer primary key check(id=1), enabled boolean not null default false, remaining integer not null check(remaining>=0), expires_at timestamptz not null,last_request bigint,last_dispatch timestamptz);
alter table hoop_private.final_dispatch_control enable row level security;
revoke all on hoop_private.final_dispatch_control from public,anon,authenticated;
insert into hoop_private.final_dispatch_control(id,enabled,remaining,expires_at) values(1,false,0,now()) on conflict do nothing;
create or replace function hoop_private.dispatch_final_research() returns text language plpgsql set search_path to '' as $$
declare s hoop_private.final_dispatch_control%rowtype; secret text;jwt text; rid bigint; failed boolean;
begin
 select * into s from hoop_private.final_dispatch_control where id=1 for update;
 if not found or not s.enabled then return 'disabled';end if;
 if s.remaining<=0 or s.expires_at<=clock_timestamp() then update hoop_private.final_dispatch_control set enabled=false where id=1;return 'exhausted';end if;
 if exists(select 1 from public.hoop_feed where kind='live' and observed_at>now()-interval '5 minutes' and jsonb_typeof(payload->'rankings')='array' and jsonb_array_length(payload->'rankings')>0) or exists(select 1 from public.hoop_collector where id=1 and jsonb_typeof(identity_cache)='array' and jsonb_array_length(identity_cache)>0 and identity_observed_at>now()-interval '5 minutes') then return 'live priority';end if;
 if not exists(select 1 from public.hoop_api_budget where id=1 and day_utc=(now() at time zone 'UTC')::date and admission_profile='goat' and max_requests-requests>1000) then return 'budget reserve';end if;
 if s.last_request is not null then
 if s.last_dispatch>now()-interval '60 seconds' and not exists(select 1 from net._http_response where id=s.last_request) then return 'pending';end if;
 select status_code is distinct from 200 or coalesce(timed_out,false) or error_msg is not null into failed from net._http_response where id=s.last_request;
 if coalesce(failed,false) and s.last_dispatch>now()-interval '10 minutes' then return 'transport backoff';end if;
 end if;
 if exists(select 1 from hooptensity_predictive_private.final_queue where lease_until>now()) then return 'leased';end if;
 if not exists(select 1 from hooptensity_predictive_private.final_queue where state='pending' and attempts<12 and next_attempt<=now()) and not exists(select 1 from (select game_id,max(observed_at) last_seen from (select game_id,observed_at from hooptensity_predictive_private.observations union all select game_id,observed_at from hooptensity_predictive_private.triple_double_observations) o group by game_id) g where last_seen<now()-interval '45 minutes' and not exists(select 1 from hooptensity_predictive_private.final_queue q where q.game_id=g.game_id) and not exists(select 1 from hooptensity_predictive_private.final_games f where f.game_id=g.game_id and f.coverage='complete')) then return 'idle';end if;
 select decrypted_secret into secret from vault.decrypted_secrets where name='hoop_scheduler_collector_secret';
 select decrypted_secret into jwt from vault.decrypted_secrets where name='hoop_scheduler_anon_jwt';
 if length(secret)<32 or secret is null or jwt is null or jwt not like 'eyJ%.%.%' then return 'credentials missing';end if;
 rid:=net.http_post(url:='https://icgtfxtfuhgcnwvldghv.supabase.co/functions/v1/final-outcome-collector',body:='{}'::jsonb,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||jwt,'x-collector-secret',secret),timeout_milliseconds:=25000);
 update hoop_private.final_dispatch_control set remaining=remaining-1,last_request=rid,last_dispatch=clock_timestamp() where id=1;
 return 'queued';
end;$$;
revoke all on function hoop_private.dispatch_final_research() from public,anon,authenticated;
commit;