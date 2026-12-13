-- Profile configuration is staged only. Existing trial limit and counters are preserved.
alter table public.hoop_api_budget add column admission_profile text not null default 'trial' check(admission_profile in ('trial','goat'));
alter table public.hoop_api_budget drop constraint hoop_api_budget_max_requests_check;
alter table public.hoop_api_budget add constraint hoop_api_budget_max_requests_check check(max_requests between 1 and (case when admission_profile='goat' then 30000 else 1800 end));
create or replace function public.hoop_api_admit() returns boolean
language sql security invoker set search_path='' as $$
 with admitted as (
 update public.hoop_api_budget set next_request=clock_timestamp()+make_interval(secs=>case when admission_profile='goat' then 1 else 13 end),
 requests=case when day_utc=(now() at time zone 'UTC')::date then requests+1 else 1 end,
 day_utc=(now() at time zone 'UTC')::date
 where id=1 and next_request<=clock_timestamp()
 and (day_utc<>(now() at time zone 'UTC')::date or requests<max_requests)
 returning id
 ) select exists(select 1 from admitted);
$$;
revoke all on function public.hoop_api_admit() from public,anon,authenticated;
grant execute on function public.hoop_api_admit() to service_role;
-- Do not change collector priority or cadence until the multi-endpoint worker is ready.
