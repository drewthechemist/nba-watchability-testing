-- Preserve accepted history on out-of-order snapshots; back off on failures.
create or replace function public.hoop_finish(p_token uuid,p_observed timestamptz,p_payload jsonb,p_delay integer,p_ok boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.hoop_collector set token=null,lease_until='-infinity',
    -- Lease is issued for 30 seconds at admission. Anchor successful cadence to admission;
    -- failures remain completion-relative. Never shorten the independent shared admission gate.
    next_poll=(case when p_ok then lease_until-interval '30 seconds' else clock_timestamp() end)+make_interval(secs=>case when p_ok then greatest(15,least(3600,p_delay))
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
create or replace function public.hoop_finish_v2(p_token uuid,p_observed timestamptz,p_payload jsonb,p_delay integer,p_ok boolean,p_history jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare previous_at timestamptz;
begin
  -- Lock collector before inspecting feed; serialize all collector completions.
  perform 1 from public.hoop_collector where id=1 and token=p_token and enabled and lease_until>clock_timestamp() for update;
  if not found then return false; end if;
  select observed_at into previous_at from public.hoop_feed where kind='live';
  if not public.hoop_finish(p_token,p_observed,p_payload,p_delay,p_ok) then return false; end if;
  if not p_ok then
    update public.hoop_collector set momentum_history='{}'::jsonb where id=1;
  elsif previous_at is null or p_observed>previous_at then
    update public.hoop_collector set momentum_history=p_history where id=1;
  end if;
  return true;
end;
$$;
revoke all on function public.hoop_finish(uuid,timestamptz,jsonb,integer,boolean) from public,anon,authenticated;
revoke all on function public.hoop_finish_v2(uuid,timestamptz,jsonb,integer,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.hoop_finish(uuid,timestamptz,jsonb,integer,boolean) to service_role;
grant execute on function public.hoop_finish_v2(uuid,timestamptz,jsonb,integer,boolean,jsonb) to service_role;
