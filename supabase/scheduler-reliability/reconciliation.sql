-- Incremental, operator-only migration. Install after ledger.sql/rpc.sql.
-- Never use elapsed time as proof of nonexecution. The operator must independently
-- verify GitHub run identity/outcome, and disable scheduling before reconciliation.
create table hoop_private.workflow_dispatch_reconciliation (
 id bigint generated always as identity primary key,
 slot_key text not null references hoop_private.workflow_dispatch_ledger(slot_key),
 previous_state text not null,
 resolution text not null check(resolution in ('bind_run','abandon_slot')),
 github_run_id bigint,
 evidence text not null check(length(evidence) between 20 and 1000),
 recorded_at timestamptz not null default clock_timestamp()
);
alter table hoop_private.workflow_dispatch_reconciliation enable row level security;
revoke all on hoop_private.workflow_dispatch_reconciliation from public,anon,authenticated,service_role;

create function hoop_private.reconcile_workflow_dispatch(
 p_key text,p_expected_state text,p_expected_updated_at timestamptz,
 p_resolution text,p_run_id bigint,p_evidence text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare l hoop_private.workflow_dispatch_ledger%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(483172,9);
 if not exists(select 1 from hoop_private.workflow_dispatch_control where id=1 and not enabled) then return false; end if;
 if p_evidence is null or length(trim(p_evidence)) not between 20 and 1000 then return false; end if;
 select * into l from hoop_private.workflow_dispatch_ledger where slot_key=p_key for update;
 if not found or l.state not in ('reserved','accepted','uncertain') or l.state is distinct from p_expected_state or l.updated_at is distinct from p_expected_updated_at then return false; end if;
 -- Protect in-flight dispatch and response recording. This is only a minimum
 -- cooldown, not evidence that an external workflow did not execute.
 if clock_timestamp()-l.updated_at<interval '10 minutes' then return false; end if;
 if p_resolution='bind_run' then
  if l.github_run_id is not null or p_run_id is null or p_run_id<=0 or exists(select 1 from hoop_private.workflow_dispatch_ledger where github_run_id=p_run_id) then return false; end if;
  update hoop_private.workflow_dispatch_ledger set state='accepted',github_run_id=p_run_id,updated_at=clock_timestamp() where slot_key=p_key;
 elsif p_resolution='abandon_slot' then
  if p_run_id is distinct from l.github_run_id then return false; end if;
  -- Abandon means terminal hold release, not proof of failure; same slot cannot retry.
  update hoop_private.workflow_dispatch_ledger set state='rejected',updated_at=clock_timestamp() where slot_key=p_key;
 else return false;
 end if;
 insert into hoop_private.workflow_dispatch_reconciliation(slot_key,previous_state,resolution,github_run_id,evidence)
 values(p_key,l.state,p_resolution,p_run_id,trim(p_evidence));
 return true;
end $$;
revoke all on function hoop_private.reconcile_workflow_dispatch(text,text,timestamptz,text,bigint,text) from public,anon,authenticated,service_role;
