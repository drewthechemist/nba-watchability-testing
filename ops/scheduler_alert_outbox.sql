-- Private notification outbox. No external delivery is enabled by this migration.
create table hoop_private.scheduler_alert_outbox (
 incident_id bigint not null references hoop_private.scheduler_incidents(id),
 revision integer not null check(revision>0),
 check_name text not null,
 severity text not null check(severity in ('warning','critical')),
 event_kind text not null check(event_kind in ('opened','changed','resolved')),
 created_at timestamptz not null default now(),
 primary key(incident_id,revision)
);
alter table hoop_private.scheduler_alert_outbox enable row level security;
revoke all on hoop_private.scheduler_alert_outbox from public,anon,authenticated,service_role;
create function hoop_private.capture_scheduler_alert()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
 insert into hoop_private.scheduler_alert_outbox(incident_id,revision,check_name,severity,event_kind)
 values(new.id,new.revision,new.check_name,new.severity,'opened');
 elsif new.revision<>old.revision then
 insert into hoop_private.scheduler_alert_outbox(incident_id,revision,check_name,severity,event_kind)
 values(new.id,new.revision,new.check_name,new.severity,case when new.resolved_at is not null then 'resolved' else 'changed' end);
 end if;
 return new;
end $$;
revoke all on function hoop_private.capture_scheduler_alert() from public,anon,authenticated,service_role;
create trigger scheduler_incident_alert after insert or update on hoop_private.scheduler_incidents
for each row execute function hoop_private.capture_scheduler_alert();
