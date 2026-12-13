-- Staged service-role interface. No activation privileges are granted.
grant usage on schema hoop_private to service_role;
grant select,insert,update on hoop_private.daily_plan to service_role;
grant execute on function hoop_private.publish_plan(date,timestamptz,timestamptz,timestamptz,integer) to service_role;
create function public.hoop_publish_operating_plan(p_date date,p_observed timestamptz,p_first timestamptz,p_last timestamptz,p_count integer)
returns text language sql security invoker set search_path='' as $$
 select hoop_private.publish_plan(p_date,p_observed,p_first,p_last,p_count);
$$;
revoke all on function public.hoop_publish_operating_plan(date,timestamptz,timestamptz,timestamptz,integer) from public,anon,authenticated;
grant execute on function public.hoop_publish_operating_plan(date,timestamptz,timestamptz,timestamptz,integer) to service_role;
