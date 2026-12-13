begin;
do $$ declare t uuid:=gen_random_uuid(); begin
 update public.hoop_api_budget set admission_profile='goat',max_requests=30000,requests=0,next_request='-infinity',day_utc=(now() at time zone 'UTC')::date;
 update public.hoop_collector set enabled=true,lease_until='-infinity',next_poll=clock_timestamp()+interval '10 seconds',identity_observed_at=clock_timestamp(),identity_cache='[{}]';
 update public.hoop_player_collector set enabled=true,token=t,lease_until=clock_timestamp()+interval '30 seconds';
 if public.hoop_player_admit(gen_random_uuid()) then raise exception 'wrong token';end if;
 if not public.hoop_player_admit(t) then raise exception 'eligible admission denied';end if;
 update public.hoop_api_budget set next_request='-infinity';
 update public.hoop_collector set next_poll=clock_timestamp();
 if public.hoop_player_admit(t) then raise exception 'score priority lost';end if;
 update public.hoop_collector set next_poll=clock_timestamp()+interval '10 seconds';
 update public.hoop_api_budget set requests=29000;
 if public.hoop_player_admit(t) then raise exception 'reserve violated';end if;
 if not public.hoop_player_defer(t) then raise exception 'deferral failed';end if;
 if (select token is not null or failures<>0 from public.hoop_player_collector where id=1) then raise exception 'deferral state invalid';end if;
end $$;
rollback;
select 'PASS: player admission, score priority, reserve and lease deferral' as result;
