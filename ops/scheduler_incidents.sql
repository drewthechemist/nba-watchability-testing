-- Staged migration. Do not apply until reviewed.
create table hoop_private.scheduler_incidents (
 id bigint generated always as identity primary key,
 check_name text not null check (check_name in ('scheduler_gate','cron_enabled','cron_heartbeat','reservation','slate_freshness','api_budget')),
 severity text not null check(severity in ('warning','critical')),
 opened_at timestamptz not null default now(),
 last_seen_at timestamptz not null default now(),
 resolved_at timestamptz,
 observations integer not null default 1 check(observations>0),
 revision integer not null default 1 check(revision>0)
);
create unique index scheduler_one_open_incident on hoop_private.scheduler_incidents(check_name) where resolved_at is null;
alter table hoop_private.scheduler_incidents enable row level security;
revoke all on hoop_private.scheduler_incidents from public,anon,authenticated,service_role;
create function hoop_private.record_scheduler_health(p_checks jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare c record;
begin
 perform pg_catalog.pg_advisory_xact_lock(483172,10);
 if jsonb_typeof(p_checks) is distinct from 'array' then raise exception 'invalid health snapshot'; end if;
 if jsonb_array_length(p_checks)<>6 then raise exception 'incomplete health snapshot'; end if;
 if (select count(distinct x.check_name) from jsonb_to_recordset(p_checks) x(check_name text,severity text))<>6 or exists(select 1 from jsonb_to_recordset(p_checks) x(check_name text,severity text) where x.check_name is null or x.check_name not in ('scheduler_gate','cron_enabled','cron_heartbeat','reservation','slate_freshness','api_budget') or x.severity is null or x.severity not in ('ok','not_due','running','warning','critical')) then raise exception 'invalid health checks'; end if;
 for c in select * from jsonb_to_recordset(p_checks) x(check_name text,severity text) loop
 if c.severity in ('warning','critical') then
 insert into hoop_private.scheduler_incidents as i(check_name,severity) values(c.check_name,c.severity)
 on conflict(check_name) where resolved_at is null do update set
 last_seen_at=now(), observations=i.observations+1,
 revision=i.revision+case when i.severity<>excluded.severity then 1 else 0 end,
 severity=excluded.severity;
 elsif c.severity='ok' then
 update hoop_private.scheduler_incidents set resolved_at=now(),revision=revision+1 where check_name=c.check_name and resolved_at is null;
 end if;
 end loop;
end $$;
revoke all on function hoop_private.record_scheduler_health(jsonb) from public,anon,authenticated,service_role;
-- Future notification deduplication key: (incident id, revision).
-- Running/not_due do not resolve an existing incident.
