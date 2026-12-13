-- Background requests yield to a due or imminent live collection.
-- Lock order matches hoop_claim: collector first, then shared budget.
create or replace function public.hoop_background_admit() returns boolean
language plpgsql security invoker set search_path='' as $$
declare c public.hoop_collector%rowtype;
begin
 select * into c from public.hoop_collector where id=1 for update;
 if not found then return false; end if;
 if c.enabled and (c.day_utc<>(now() at time zone 'UTC')::date or c.requests<c.max_requests)
 and (c.lease_until>clock_timestamp() or c.next_poll<=clock_timestamp()+interval '13 seconds')
 then return false; end if;
 return public.hoop_api_admit();
end;
$$;
revoke all on function public.hoop_background_admit() from public,anon,authenticated;
grant execute on function public.hoop_background_admit() to service_role;
