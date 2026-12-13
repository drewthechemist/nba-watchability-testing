-- Cache only normalized identity fields, fenced by the score collector's lease.
alter table public.hoop_collector add column if not exists identity_cache jsonb not null default '[]'::jsonb check(jsonb_typeof(identity_cache)='array' and octet_length(identity_cache::text)<65536);
alter table public.hoop_collector add column if not exists identity_observed_at timestamptz;
create function public.hoop_identity_read() returns jsonb language sql security invoker set search_path='' as $$
 select case when enabled and identity_observed_at between clock_timestamp()-interval '30 seconds' and clock_timestamp() then identity_cache else null end from public.hoop_collector where id=1;
$$;
create function public.hoop_finish_v3(p_token uuid,p_observed timestamptz,p_payload jsonb,p_delay integer,p_ok boolean,p_history jsonb,p_identity jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare prev timestamptz;
begin
 perform 1 from public.hoop_collector where id=1 and token=p_token and enabled and lease_until>clock_timestamp() for update;
 if not found then return false; end if;
 select observed_at into prev from public.hoop_feed where kind='live';
 if not public.hoop_finish_v2(p_token,p_observed,p_payload,p_delay,p_ok,p_history) then return false; end if;
 if not p_ok then update public.hoop_collector set identity_cache='[]',identity_observed_at=null where id=1;
 elsif prev is null or p_observed>prev then
 update public.hoop_collector set identity_cache=p_identity,identity_observed_at=p_observed where id=1;
 end if;
 return true;
end;
$$;
create function public.hoop_player_history_read() returns jsonb language sql security invoker set search_path='' as $$
 select case when enabled and observed_at between clock_timestamp()-interval '30 seconds' and clock_timestamp() and exists(select 1 from public.hoop_api_budget where id=1 and admission_profile='goat') then history else '{}'::jsonb end from public.hoop_player_collector where id=1;
$$;
revoke all on function public.hoop_identity_read(),public.hoop_player_history_read(),public.hoop_finish_v3(uuid,timestamptz,jsonb,integer,boolean,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.hoop_identity_read(),public.hoop_player_history_read(),public.hoop_finish_v3(uuid,timestamptz,jsonb,integer,boolean,jsonb,jsonb) to service_role;
