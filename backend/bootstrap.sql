-- Draft bootstrap for dedicated Hooptensity project only; not applied.
begin;
create table if not exists public.hoop_feed (
  kind text primary key check(kind in ('pregame','live','replay')),
  observed_at timestamptz not null,
  payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<262144)
);
alter table public.hoop_feed enable row level security;
revoke all on public.hoop_feed from public, anon, authenticated;
grant select on public.hoop_feed to anon,authenticated;
grant select,insert,update on public.hoop_feed to service_role;
create policy hoop_feed_read on public.hoop_feed for select to anon,authenticated using (true);
create table if not exists public.hoop_collector (
  id integer primary key check(id=1),
  enabled boolean not null default false,
  next_poll timestamptz not null default now(),
  lease_until timestamptz not null default '-infinity',
  token uuid,
  day_utc date not null default (now() at time zone 'UTC')::date,
  requests integer not null default 0,
  max_requests integer not null default 1800 check(max_requests between 1 and 10000),
  failures integer not null default 0,
  momentum_history jsonb not null default '{}' check(jsonb_typeof(momentum_history)='object' and octet_length(momentum_history::text)<262144),
  momentum_enabled boolean not null default false
);
insert into public.hoop_collector(id) values(1) on conflict do nothing;
alter table public.hoop_collector enable row level security;
revoke all on public.hoop_collector from public,anon,authenticated;
grant select,update on public.hoop_collector to service_role;
create or replace function public.hoop_claim(p_token uuid)
returns boolean language sql security invoker set search_path='' as $$
  with claimed as (
    update public.hoop_collector set token=p_token,lease_until=clock_timestamp()+interval '30 seconds',
      requests=case when day_utc=(now() at time zone 'UTC')::date then requests+1 else 1 end,
      day_utc=(now() at time zone 'UTC')::date
    where id=1 and enabled and next_poll<=clock_timestamp() and lease_until<=clock_timestamp()
      and (day_utc<>(now() at time zone 'UTC')::date or requests<max_requests)
    returning id
  ) select exists(select 1 from claimed);
$$;
create or replace function public.hoop_finish(p_token uuid,p_observed timestamptz,p_payload jsonb,p_delay integer,p_ok boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.hoop_collector set token=null,lease_until='-infinity',
    next_poll=clock_timestamp()+make_interval(secs=>greatest(15,least(3600,p_delay))),
    failures=case when p_ok then 0 else failures+1 end
  where id=1 and token=p_token and lease_until>clock_timestamp() and enabled;
  if not found then return false; end if;
  if p_ok then
    if p_payload is null or p_observed is null or p_observed>clock_timestamp()+interval '5 seconds' then raise exception 'invalid snapshot'; end if;
    insert into public.hoop_feed(kind,observed_at,payload) values('live',p_observed,p_payload)
    on conflict(kind) do update set observed_at=excluded.observed_at,payload=excluded.payload
      where public.hoop_feed.observed_at<excluded.observed_at;
  end if;
  return true;
end;
$$;
revoke all on function public.hoop_claim(uuid) from public,anon,authenticated;
revoke all on function public.hoop_finish(uuid,timestamptz,jsonb,integer,boolean) from public,anon,authenticated;
grant execute on function public.hoop_claim(uuid) to service_role;
grant execute on function public.hoop_finish(uuid,timestamptz,jsonb,integer,boolean) to service_role;
create or replace function public.hoop_context(p_token uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('history',momentum_history,'enabled',momentum_enabled)
 from public.hoop_collector where id=1 and token=p_token and enabled and lease_until>clock_timestamp();
$$;
create or replace function public.hoop_finish_v2(p_token uuid,p_observed timestamptz,p_payload jsonb,p_delay integer,p_ok boolean,p_history jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  -- Same transaction and row lock as publishing; stale workers cannot update history.
  if not public.hoop_finish(p_token,p_observed,p_payload,p_delay,p_ok) then return false; end if;
  update public.hoop_collector set momentum_history=case when p_ok then p_history else '{}'::jsonb end where id=1;
  return true;
end;
$$;
revoke all on function public.hoop_context(uuid) from public,anon,authenticated;
revoke all on function public.hoop_finish_v2(uuid,timestamptz,jsonb,integer,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.hoop_context(uuid) to service_role;
grant execute on function public.hoop_finish_v2(uuid,timestamptz,jsonb,integer,boolean,jsonb) to service_role;
commit;
