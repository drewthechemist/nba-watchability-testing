-- Review-only proposal; no production migration or scheduling.
begin;
create table hooptensity_predictive_private.monitor_runs (
 model_version text not null check(length(btrim(model_version)) between 1 and 80),
 slot bigint not null check(slot>=0 and slot%300=0),
 token uuid not null,
 claimed_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz,
 result jsonb,
 primary key(model_version,slot),
 check ((finished_at is null and result is null) or
        (finished_at is not null and result is not null and jsonb_typeof(result)='object')),
 check (finished_at is null or finished_at>=claimed_at)
);
alter table hooptensity_predictive_private.monitor_runs enable row level security;
revoke all on hooptensity_predictive_private.monitor_runs from public,anon,authenticated;
grant select,insert,update,delete on hooptensity_predictive_private.monitor_runs to service_role;
commit;
