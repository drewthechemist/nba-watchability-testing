begin;
do $$ declare t uuid:=gen_random_uuid(); n timestamptz; begin
 update public.hoop_api_budget set admission_profile='trial',max_requests=1800,requests=0,next_request='-infinity';
 update public.hoop_collector set enabled=true,token=t,lease_until=clock_timestamp()+interval '30 seconds',next_poll='-infinity',requests=0;
 if not public.hoop_finish(t,clock_timestamp(),'{"rankings":[],"model":"test"}',5,true) then raise exception 'trial finish failed'; end if;
 select next_poll into n from public.hoop_collector where id=1;
 if n<clock_timestamp()+interval '14 seconds' then raise exception 'trial cadence weakened'; end if;
 update public.hoop_api_budget set admission_profile='goat',max_requests=30000,next_request='-infinity';
 update public.hoop_collector set token=t,lease_until=clock_timestamp()+interval '30 seconds',max_requests=20000;
 if not public.hoop_finish(t,clock_timestamp(),'{"rankings":[],"model":"test"}',5,true) then raise exception 'goat finish failed'; end if;
 select next_poll into n from public.hoop_collector where id=1;
 if n<clock_timestamp()+interval '4 seconds' or n>clock_timestamp()+interval '6 seconds' then raise exception 'goat cadence incorrect'; end if;
 if not public.hoop_background_admit() then raise exception 'goat background starved'; end if;
 update public.hoop_api_budget set next_request='-infinity';
 update public.hoop_collector set next_poll=clock_timestamp();
 if public.hoop_background_admit() then raise exception 'due score priority lost'; end if;
end $$;
rollback;
select 'PASS: profile cadence, background opportunity and score priority' as result;
