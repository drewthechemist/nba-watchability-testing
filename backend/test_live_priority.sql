begin;
do $$ begin
 if has_function_privilege('anon','public.hoop_background_admit()','execute') or has_function_privilege('authenticated','public.hoop_background_admit()','execute') then raise exception 'public access'; end if;
end $$;
set local role service_role;
do $$
begin
 update public.hoop_api_budget set requests=0,max_requests=100,next_request='-infinity',day_utc=(now() at time zone 'UTC')::date;
 update public.hoop_collector set enabled=true,next_poll=clock_timestamp()+interval '8 seconds',lease_until='-infinity',requests=0,max_requests=100,day_utc=(now() at time zone 'UTC')::date;
 if public.hoop_background_admit() then raise exception 'imminent live request not protected'; end if;
 if (select requests from public.hoop_api_budget where id=1)<>0 then raise exception 'denial consumed budget'; end if;
 update public.hoop_collector set next_poll=clock_timestamp()+interval '60 seconds',lease_until=clock_timestamp()+interval '20 seconds';
 if public.hoop_background_admit() then raise exception 'active live lease not protected'; end if;
 update public.hoop_collector set lease_until='-infinity';
 if not public.hoop_background_admit() then raise exception 'safe background window denied'; end if;
 update public.hoop_api_budget set next_request='-infinity';
 update public.hoop_collector set next_poll='-infinity';
 if public.hoop_background_admit() then raise exception 'due live request not protected'; end if;
 if not public.hoop_claim(gen_random_uuid()) then raise exception 'live request denied'; end if;
 update public.hoop_api_budget set next_request='-infinity';
 update public.hoop_collector set enabled=false;
 if not public.hoop_background_admit() then raise exception 'disabled collector blocks background'; end if;
end $$;
rollback;
select 'PASS: live priority, safe background windows, quota and isolation' as result;
