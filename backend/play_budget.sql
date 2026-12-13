-- Pure capacity policy for optional play requests. Server-side enforcement must call
-- this policy under the shared budget lock before every optional admission.
create function public.hoop_play_allowance(p_remaining integer,p_seconds_left integer)
returns integer language sql immutable security invoker set search_path='' as $$
 select case when p_remaining is null or p_seconds_left is null or p_remaining<0 or p_seconds_left<0 or p_seconds_left>86400 then 0
 else greatest(0,p_remaining-1000-160-ceil(p_seconds_left/5.0)::integer-ceil(p_seconds_left/10.0)::integer) end;
$$;
revoke all on function public.hoop_play_allowance(integer,integer) from public,anon,authenticated;
grant execute on function public.hoop_play_allowance(integer,integer) to service_role;
