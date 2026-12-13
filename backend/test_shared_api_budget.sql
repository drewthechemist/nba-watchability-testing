begin;
do $$ begin
 if has_function_privilege('anon','public.hoop_api_admit()','execute') or has_function_privilege('authenticated','public.hoop_api_admit()','execute') then raise exception 'public budget access'; end if;
end $$;
set local role service_role;
do $$
begin
 update public.hoop_api_budget set requests=0,max_requests=2,next_request='-infinity',day_utc=(now() at time zone 'UTC')::date;
 update public.hoop_collector set enabled=true,next_poll='-infinity',lease_until='-infinity',requests=0,max_requests=10;
 if not public.hoop_api_admit() then raise exception 'first admission denied'; end if;
 if public.hoop_claim(gen_random_uuid()) then raise exception 'collector bypassed shared spacing'; end if;
 if (select requests from public.hoop_collector where id=1)<>0 then raise exception 'denied claim consumed collector quota'; end if;
 update public.hoop_api_budget set next_request='-infinity';
 if not public.hoop_claim(gen_random_uuid()) then raise exception 'collector admission denied'; end if;
 update public.hoop_api_budget set next_request='-infinity';
 if public.hoop_api_admit() then raise exception 'daily quota bypassed'; end if;
 update public.hoop_api_budget set day_utc=day_utc-1;
 if not public.hoop_api_admit() then raise exception 'daily rollover failed'; end if;
 if (select requests from public.hoop_api_budget where id=1)<>1 then raise exception 'incorrect rollover count'; end if;
end $$;
rollback;
select 'PASS: shared spacing, quota, collector integration and role isolation' as result;
