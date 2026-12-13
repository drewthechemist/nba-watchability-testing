-- Private schedule-driven planning only. No cron or collector activation.
-- A trusted publisher must supply a complete schedule, including explicit empty slates.
create table hoop_private.daily_plan(
 service_date date primary key, observed_at timestamptz not null,
 first_tip timestamptz,last_tip timestamptz,
 check((first_tip is null and last_tip is null) or (first_tip is not null and last_tip is not null and first_tip<=last_tip)),
 check(first_tip is null or (first_tip at time zone 'America/New_York')::date=service_date),
 check(last_tip is null or last_tip<((service_date+1)+time '04:00') at time zone 'America/New_York')
);
alter table hoop_private.daily_plan enable row level security;
revoke all on hoop_private.daily_plan from public,anon,authenticated,service_role;
create function hoop_private.planned_window(p_now timestamptz,p_date date,p_observed timestamptz,p_first timestamptz,p_last timestamptz)
returns text language sql stable security invoker set search_path='' as $$
 select case
 when p_now is null or p_date is null or p_observed is null or p_observed>p_now or p_observed<p_now-interval '18 hours' then 'schedule unavailable'
 when p_first is null and p_last is null then 'no games'
 when p_first is null or p_last is null or p_last<p_first or (p_first at time zone 'America/New_York')::date<>p_date then 'invalid schedule'
 when p_now<p_first-interval '15 minutes' then 'standby'
 when p_now>=least(p_last+interval '4 hours',((p_date+1)+time '04:00') at time zone 'America/New_York') then 'window ended'
 else 'eligible'
 end;
$$;
revoke all on function hoop_private.planned_window(timestamptz,date,timestamptz,timestamptz,timestamptz) from public,anon,authenticated,service_role;
