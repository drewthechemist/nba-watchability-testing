-- Review-only monitoring extension. Preserve the existing six-check recorder contract.
-- Combine the existing slate freshness result with authoritative plan availability.
-- Intended call site: scheduler_health_snapshot(), slate_freshness severity only.
create or replace function hoop_private.operating_plan_health(p_now timestamptz,p_enabled boolean,p_managed boolean,p_date date,p_observed timestamptz,p_first timestamptz,p_last timestamptz,p_count integer)
returns text language sql stable security invoker set search_path='' as $fn$
 select case
 when p_enabled is not true then 'not_due'
 when p_managed is true then 'ok'
 when (p_now at time zone 'America/New_York')::time < time '06:00' then 'not_due'
 when p_date is distinct from (p_now at time zone 'America/New_York')::date then 'critical'
 when p_observed is null or p_observed>p_now or p_observed<p_now-interval '18 hours' then 'critical'
 when (p_observed at time zone 'America/New_York')::date is distinct from p_date then 'critical'
 when p_count is null or p_count not between 0 and 15 then 'critical'
 when p_count=0 and (p_first is not null or p_last is not null) then 'critical'
 when p_count>0 and (p_first is null or p_last is null or p_last<p_first or (p_first at time zone 'America/New_York')::date is distinct from p_date or (p_last at time zone 'America/New_York')::date is distinct from p_date) then 'critical'
 else 'ok' end;
$fn$;
revoke all on function hoop_private.operating_plan_health(timestamptz,boolean,boolean,date,timestamptz,timestamptz,timestamptz,integer) from public,anon,authenticated,service_role;

create or replace function hoop_private.merge_slate_health(p_existing text,p_plan text)
returns text language sql immutable security invoker set search_path='' as $fn$
 select case when p_existing='critical' or p_plan='critical' then 'critical'
 when p_existing='warning' or p_plan='warning' then 'warning'
 else p_existing end;
$fn$;
revoke all on function hoop_private.merge_slate_health(text,text) from public,anon,authenticated,service_role;

-- Integration intentionally not activated. Replace only slate_freshness severity
-- after isolated SQL tests pass. No changes to cron, startup gates, collector,
-- external notifications, budgets, or public feeds.
