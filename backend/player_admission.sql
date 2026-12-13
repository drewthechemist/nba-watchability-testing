-- Staged GOAT-only worker admission. Lock order: score, player, budget.
create function public.hoop_player_admit(p_token uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare c public.hoop_collector%rowtype;
begin
 select * into c from public.hoop_collector where id=1 for update;
 if not found or not c.enabled or c.lease_until>clock_timestamp() or c.next_poll<=clock_timestamp()+interval '1 second' then return false; end if;
 if c.identity_observed_at is null or c.identity_observed_at<clock_timestamp()-interval '30 seconds' or jsonb_array_length(c.identity_cache)=0 then return false; end if;
 perform 1 from public.hoop_player_collector where id=1 and enabled and token=p_token and lease_until>clock_timestamp() for update;
 if not found then return false; end if;
 perform 1 from public.hoop_api_budget where id=1 and admission_profile='goat' and (day_utc<>(now() at time zone 'UTC')::date or max_requests-requests>1000) for update;
 if not found then return false; end if;
 return public.hoop_api_admit();
end;
$$;
revoke all on function public.hoop_player_admit(uuid) from public,anon,authenticated;
grant execute on function public.hoop_player_admit(uuid) to service_role;
-- A normal admission deferral is not a provider failure.
create function public.hoop_player_defer(p_token uuid) returns boolean
language sql security invoker set search_path='' as $$
 with released as (
 update public.hoop_player_collector set token=null,lease_until='-infinity',next_poll=clock_timestamp()+interval '5 seconds'
 where id=1 and enabled and token=p_token and lease_until>clock_timestamp() returning id
 ) select exists(select 1 from released);
$$;
revoke all on function public.hoop_player_defer(uuid) from public,anon,authenticated;
grant execute on function public.hoop_player_defer(uuid) to service_role;
