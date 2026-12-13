-- Shared upstream admission gate: one request start every 13 seconds across managed clients.
-- Service-only, no provider credentials stored here.
create table public.hoop_api_budget (
 id integer primary key check(id=1),
 next_request timestamptz not null default '-infinity',
 day_utc date not null default (now() at time zone 'UTC')::date,
 requests integer not null default 0,
 max_requests integer not null default 1800 check(max_requests between 1 and 10000)
);
insert into public.hoop_api_budget(id) values(1);
alter table public.hoop_api_budget enable row level security;
revoke all on public.hoop_api_budget from public,anon,authenticated;
grant select,update on public.hoop_api_budget to service_role;
create function public.hoop_api_admit() returns boolean
language sql security invoker set search_path='' as $$
 with admitted as (
 update public.hoop_api_budget set next_request=clock_timestamp()+interval '13 seconds',
 requests=case when day_utc=(now() at time zone 'UTC')::date then requests+1 else 1 end,
 day_utc=(now() at time zone 'UTC')::date
 where id=1 and next_request<=clock_timestamp()
 and (day_utc<>(now() at time zone 'UTC')::date or requests<max_requests)
 returning id
 ) select exists(select 1 from admitted);
$$;
revoke all on function public.hoop_api_admit() from public,anon,authenticated;
grant execute on function public.hoop_api_admit() to service_role;
-- Collector admission and lease are one transaction. Failed budget admission leaves no lease.
create or replace function public.hoop_claim(p_token uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.hoop_collector where id=1 and enabled
 and next_poll<=clock_timestamp() and lease_until<=clock_timestamp()
 and (day_utc<>(now() at time zone 'UTC')::date or requests<max_requests) for update;
 if not found then return false; end if;
 if not public.hoop_api_admit() then return false; end if;
 update public.hoop_collector set token=p_token,lease_until=clock_timestamp()+interval '30 seconds',
 requests=case when day_utc=(now() at time zone 'UTC')::date then requests+1 else 1 end,
 day_utc=(now() at time zone 'UTC')::date where id=1;
 return true;
end;
$$;
