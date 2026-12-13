begin;
do $$ declare t timestamptz:=clock_timestamp(); d date:=(t at time zone 'America/New_York')::date; f timestamptz; l timestamptz; result text; begin
 if hoop_private.start_scheduled_live()<>'disabled' then raise exception 'default activation';end if;
 update hoop_private.startup_control set enabled=true where id=1;
 update public.hoop_api_budget set admission_profile='goat',max_requests=30000 where id=1;
 if hoop_private.start_scheduled_live()<>'entitlement unverified' then raise exception 'unverified entitlement';end if;
 update public.hoop_api_budget set admission_profile='trial',max_requests=1800,requests=59,day_utc=(t at time zone 'UTC')::date where id=1;
 f:=greatest((d+time '00:00') at time zone 'America/New_York',t-interval '1 minute');
 l:=least(t+interval '1 hour',(((d+1)+time '00:00') at time zone 'America/New_York')-interval '1 second');
 if l>=f then
 perform hoop_private.publish_plan(d,t,f,l,2);
 result:=hoop_private.start_scheduled_live();
 if result<>'armed' then raise exception 'trial activation failed: %',result;end if;
 if not (select enabled and remaining<=1500 from hoop_private.scheduler where id=1) then raise exception 'trial score allowance';end if;
 if (select enabled from hoop_private.player_scheduler where id=1) or (select enabled from hoop_private.play_scheduler where id=1) then raise exception 'optional worker enabled in trial';end if;
 if (select requests from public.hoop_api_budget where id=1)<>59 then raise exception 'budget changed';end if;
 if hoop_private.start_scheduled_live()<>'already started' then raise exception 'duplicate activation';end if;
 perform hoop_private.stop_all_live();
 end if;
 if has_function_privilege('anon','hoop_private.start_scheduled_live()','execute') then raise exception 'public access';end if;
end $$;
rollback;
select 'PASS: transactional trial arming, entitlement, duplicate start and preserved counters';
