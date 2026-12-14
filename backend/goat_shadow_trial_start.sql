-- Bounded score + player trial; 120 score dispatches, 60 player dispatches and 60 play admissions; sync60 shadow comparison. Reserve is not a request allowance.
begin;
lock table hoop_private.startup_control,hoop_private.scheduler,hoop_private.player_scheduler,hoop_private.play_scheduler,public.hoop_collector,public.hoop_player_collector,public.hoop_play_collector,public.hoop_api_budget,public.hoop_observation_control in share row exclusive mode;
do $trial$
declare t timestamptz:=clock_timestamp(); used integer; collector_used integer; j bigint; reserve integer;
begin
 if not exists(select 1 from hoop_private.startup_control where id=1 and not enabled and not managed_active) or exists(select 1 from hoop_private.scheduler where enabled) or exists(select 1 from hoop_private.player_scheduler where enabled) or exists(select 1 from hoop_private.play_scheduler where enabled) or exists(select 1 from public.hoop_collector where enabled or lease_until>t) or exists(select 1 from public.hoop_player_collector where enabled or lease_until>t) or exists(select 1 from public.hoop_play_collector where enabled or lease_until>t) or exists(select 1 from public.hoop_observation_control where enabled) then raise exception 'not in standby';end if;
 if not hoop_private.finalize_transport_drain() then raise exception 'prior transport drain unverified';end if;
 if exists(select 1 from net.http_request_queue) then raise exception 'pending HTTP requests';end if;
 if (select count(*) from cron.job where jobname='hoop_live_dispatch' and not active and command='select hoop_private.automatic_tick();' and schedule='5 seconds')<>1 or exists(select 1 from cron.job where active and jobname like 'hoop%') then raise exception 'unexpected cron configuration';end if;
 if (t+interval '20 minutes') at time zone 'UTC' >= (((t at time zone 'UTC')::date+1)::timestamp) then raise exception 'trial cannot cross UTC budget rollover';end if;
 if exists(select 1 from hoop_private.scheduler s where s.last_request is not null and (not exists(select 1 from net._http_response r where r.id=s.last_request) or exists(select 1 from net.http_request_queue q where q.id=s.last_request))) then raise exception 'prior request drain unverified';end if;
 select case when day_utc=(t at time zone 'UTC')::date then requests else 0 end into strict used from public.hoop_api_budget where id=1;
 select case when day_utc=(t at time zone 'UTC')::date then requests else 0 end into strict collector_used from public.hoop_collector where id=1;
 reserve:=1160+ceil(extract(epoch from ((date_trunc('day',t at time zone 'UTC')+interval '1 day') at time zone 'UTC')-t)/5)::integer+ceil(extract(epoch from ((date_trunc('day',t at time zone 'UTC')+interval '1 day') at time zone 'UTC')-t)/10)::integer;
 if used+reserve+240>30000 or collector_used+120>30000 then raise exception 'insufficient capacity';end if;
 update public.hoop_api_budget set admission_profile='goat',max_requests=used+reserve+240 where id=1;
 update public.hoop_collector set enabled=true,next_poll='-infinity',max_requests=collector_used+120,momentum_enabled=true,momentum_history='{}',identity_cache='[]',identity_observed_at=null where id=1;
 update public.hoop_observation_control set enabled=true,remaining=120,expires_at=t+interval '20 minutes' where id=1;
 update hoop_private.scheduler set enabled=true,remaining=120,expires_at=t+interval '20 minutes',next_dispatch='-infinity',last_request=null,budget_pacing=false where id=1;
 if exists(select 1 from hoop_private.player_scheduler s where s.last_request is not null and (not exists(select 1 from net._http_response r where r.id=s.last_request) or exists(select 1 from net.http_request_queue q where q.id=s.last_request))) then raise exception 'prior player drain unverified';end if;
 update public.hoop_player_collector set enabled=true,next_poll='-infinity',history='{}',observed_at=null,failures=0 where id=1;
 update hoop_private.player_scheduler set enabled=true,remaining=60,expires_at=t+interval '20 minutes',next_dispatch='-infinity',last_request=null where id=1;
 if exists(select 1 from hoop_private.play_scheduler s where s.last_request is not null and (not exists(select 1 from net._http_response r where r.id=s.last_request) or exists(select 1 from net.http_request_queue q where q.id=s.last_request))) then raise exception 'prior play drain unverified';end if;
 update public.hoop_play_collector set enabled=true,remaining=60,expires_at=t+interval '20 minutes',next_poll='-infinity',history='{}' where id=1;
 update hoop_private.play_scheduler set enabled=true,remaining=60,expires_at=t+interval '20 minutes',next_dispatch='-infinity',pending_until='-infinity',last_request=null where id=1;
 -- Manual trial dispatcher: automatically disables collection on quota/deadline. Restore automatic_tick after drain.
 select jobid into strict j from cron.job where jobname='hoop_live_dispatch';
 perform cron.alter_job(job_id:=j,schedule:='1 second',command:='select hoop_private.dispatch_tick();',active:=true);
end $trial$;
commit;
select expires_at,remaining,enabled,(select requests from public.hoop_api_budget where id=1) initial_budget,(select coalesce(max(id),0) from net._http_response) response_id_floor from hoop_private.scheduler where id=1;
