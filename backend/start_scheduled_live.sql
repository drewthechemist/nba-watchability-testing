-- Offline-staged transactional activation. No cron is created or activated.
-- Operator must separately verify dispatcher wiring before enabling automation.
create function hoop_private.start_scheduled_live() returns text
language plpgsql security invoker set search_path='' as $$
declare j jsonb; t timestamptz; deadline timestamptz; d date; profile text;
 available integer; capacity integer; scores integer; players integer; plays integer;
begin
 perform 1 from hoop_private.startup_control where id=1 for update;
 perform 1 from hoop_private.scheduler where id=1 for update;
 perform 1 from hoop_private.player_scheduler where id=1 for update;
 perform 1 from hoop_private.play_scheduler where id=1 for update;
 perform 1 from public.hoop_collector where id=1 for update;
 perform 1 from public.hoop_player_collector where id=1 for update;
 perform 1 from public.hoop_play_collector where id=1 for update;
 perform 1 from public.hoop_api_budget where id=1 for update;
 perform 1 from public.hoop_observation_control where id=1 for update;
 d:=(clock_timestamp() at time zone 'America/New_York')::date;
 perform 1 from hoop_private.daily_plan where service_date=d for share;
 j:=hoop_private.startup_preview();
 if j->>'status'<>'eligible' then return j->>'status';end if;
 -- Fail closed on unresolved previous transport requests, even if a lease expired.
 if exists(select 1 from hoop_private.scheduler s where s.last_request is not null and not exists(select 1 from net._http_response r where r.id=s.last_request))
 or exists(select 1 from hoop_private.player_scheduler s where s.last_request is not null and not exists(select 1 from net._http_response r where r.id=s.last_request))
 or exists(select 1 from hoop_private.play_scheduler s where s.last_request is not null and not exists(select 1 from net._http_response r where r.id=s.last_request))
 then return 'transport drain unverified';end if;
 t:=clock_timestamp();deadline:=(j->>'deadline')::timestamptz;profile:=j->>'profile';
 if deadline<=t or (j->>'service_date')::date<>d then return 'window ended';end if;
 available:=(j->>'available')::integer;
 -- Retain background headroom. Cap optional work after reserving score capacity.
 capacity:=greatest(0,available-case when profile='goat' then 1160 else 160 end);
 if capacity<60 then return 'insufficient operating capacity';end if;
 scores:=least(capacity,case when profile='goat' then least(15000,ceil(extract(epoch from deadline-t)/5)::integer+1) else 1500 end);
 players:=case when profile='goat' then least(10000,ceil(extract(epoch from deadline-t)/10)::integer+1,greatest(0,capacity-scores)) else 0 end;
 plays:=case when profile='goat' then least(15000,greatest(0,capacity-scores-players)) else 0 end;
 update public.hoop_collector set enabled=true,next_poll='-infinity',token=null,lease_until='-infinity',
 max_requests=least(30000,(case when day_utc=(t at time zone 'UTC')::date then requests else 0 end)+scores),
 momentum_enabled=(profile='goat'),momentum_history='{}',identity_cache='[]',identity_observed_at=null where id=1;
 update hoop_private.scheduler set enabled=true,remaining=scores,expires_at=deadline,next_dispatch='-infinity',last_request=null,budget_pacing=true where id=1;
 update public.hoop_player_collector set enabled=players>0,next_poll='-infinity',token=null,lease_until='-infinity',history='{}',observed_at=null where id=1;
 update hoop_private.player_scheduler set enabled=players>0,remaining=players,expires_at=deadline,next_dispatch='-infinity',last_request=null where id=1;
 update public.hoop_play_collector set enabled=plays>0,remaining=plays,expires_at=deadline,next_poll='-infinity',token=null,lease_until='-infinity',history='{}' where id=1;
 update hoop_private.play_scheduler set enabled=plays>0,remaining=plays,expires_at=deadline,next_dispatch='-infinity',pending_until='-infinity',last_request=null where id=1;
 update hoop_private.startup_control set last_started=d,managed_active=true where id=1;
 return 'armed';
end;
$$;
revoke all on function hoop_private.start_scheduled_live() from public,anon,authenticated,service_role;
