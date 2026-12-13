begin;
do $$ begin
 if (select admission_profile from public.hoop_api_budget where id=1)<>'trial' then raise exception 'trial default changed'; end if;
 if has_function_privilege('anon','public.hoop_api_admit()','execute') then raise exception 'public access'; end if;
 update public.hoop_api_budget set next_request='-infinity',requests=0,max_requests=1800,day_utc=(now() at time zone 'UTC')::date;
 if not public.hoop_api_admit() then raise exception 'trial admission failed'; end if;
 if (select next_request from public.hoop_api_budget where id=1)<clock_timestamp()+interval '12 seconds' then raise exception 'trial spacing'; end if;
 if public.hoop_api_admit() then raise exception 'trial spacing bypass'; end if;
 update public.hoop_api_budget set admission_profile='goat',max_requests=30000,next_request='-infinity';
 if not public.hoop_api_admit() then raise exception 'goat admission failed'; end if;
 if (select requests from public.hoop_api_budget where id=1)<>2 then raise exception 'profile change reset count'; end if;
 if (select next_request from public.hoop_api_budget where id=1)>clock_timestamp()+interval '1 second' then raise exception 'goat spacing'; end if;
 if public.hoop_api_admit() then raise exception 'goat spacing bypass'; end if;
 update public.hoop_api_budget set requests=30000,next_request='-infinity';
 if public.hoop_api_admit() then raise exception 'goat cap bypass'; end if;
end $$;
rollback;
select 'PASS: profile limits, spacing, counter continuity and isolation' as result;
