-- Exact hosted function definition captured 2026-12-13. Operator-only rollback evidence; stop collection before restoring.
CREATE OR REPLACE FUNCTION public.hoop_finish(p_token uuid, p_observed timestamp with time zone, p_payload jsonb, p_delay integer, p_ok boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  update public.hoop_collector set token=null,lease_until='-infinity',
    next_poll=clock_timestamp()+make_interval(secs=>case when p_ok then greatest(15,least(3600,p_delay))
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
$function$;
