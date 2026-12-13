-- Requires admission_profiles.sql. Staged; default trial behavior unchanged.
alter table public.hoop_collector drop constraint hoop_collector_max_requests_check;
alter table public.hoop_collector add constraint hoop_collector_max_requests_check check(max_requests between 1 and 30000);
-- Preserve accepted history on out-of-order snapshots; back off on failures.
create or replace function public.hoop_finish(p_token uuid,p_observed timestamptz,p_payload jsonb,p_delay integer,p_ok boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.hoop_collector set token=null,lease_until='-infinity',
    -- Lease is issued for 30 seconds at admission. Anchor successful cadence to admission;
    -- failures remain completion-relative. Never shorten the independent shared admission gate.
    next_poll=(case when p_ok then lease_until-interval '30 seconds' else clock_timestamp() end)+make_interval(secs=>case when p_ok then greatest(case when exists(select 1 from public.hoop_api_budget where id=1 and admission_profile='goat') then 5 else 15 end,least(3600,p_delay))
      else greatest(60,least(900,60*(1<<least(4,greatest(0,failures))))) end),
    failures=case when p_ok then 0 else least(failures+1,1000000) end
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

create or replace function public.hoop_background_admit() returns boolean
language plpgsql security invoker set search_path='' as $$
declare c public.hoop_collector%rowtype; spacing integer;
begin
 select * into c from public.hoop_collector where id=1 for update;
 if not found then return false; end if;
 select case when admission_profile='goat' then 1 else 13 end into spacing from public.hoop_api_budget where id=1;
 if spacing is null then return false; end if;
 if c.enabled and (c.day_utc<>(now() at time zone 'UTC')::date or c.requests<c.max_requests)
 and (c.lease_until>clock_timestamp() or c.next_poll<=clock_timestamp()+make_interval(secs=>spacing))
 then return false; end if;
 return public.hoop_api_admit();
end;
$$;
revoke all on function public.hoop_background_admit() from public,anon,authenticated;
grant execute on function public.hoop_background_admit() to service_role;
