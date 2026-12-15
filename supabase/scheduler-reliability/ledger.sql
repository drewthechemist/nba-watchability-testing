-- Staged migration; NOT applied to production.
create schema if not exists hoop_private;
create table hoop_private.workflow_dispatch_control (
 id integer primary key check(id=1),
 enabled boolean not null default false
);
insert into hoop_private.workflow_dispatch_control(id) values(1);
create table hoop_private.workflow_dispatch_ledger (
 slot_key text primary key,
 kind text not null check(kind in ('pregame','injury')),
 state text not null check(state in ('reserved','accepted','uncertain','rejected','completed')),
 claimed_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 github_run_id bigint unique,
 check(length(slot_key) between 1 and 80)
);
alter table hoop_private.workflow_dispatch_control enable row level security;
alter table hoop_private.workflow_dispatch_ledger enable row level security;
revoke all on hoop_private.workflow_dispatch_control,hoop_private.workflow_dispatch_ledger from public,anon,authenticated;
-- Reserve durably before any external request. Unknown outcomes block subsequent
-- dispatches until reconciled; there is deliberately no automatic lease expiry.
create function hoop_private.reserve_workflow_slot(p_key text,p_kind text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer; t timestamptz:=clock_timestamp(); local_time timestamp;
begin
 if p_key is null or p_kind is null then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(483172,9);
 if not exists(select 1 from hoop_private.workflow_dispatch_control where id=1 and enabled) then return false; end if;
 if exists(select 1 from hoop_private.workflow_dispatch_ledger where state in ('reserved','accepted','uncertain')) then return false; end if;
 local_time:=t at time zone 'America/New_York';
 if p_kind='pregame' then
   if extract(hour from local_time) not in (5,13) or p_key<>to_char(local_time,'YYYY-MM-DD')||':pregame:'||extract(hour from local_time)::int::text then return false; end if;
 elsif p_kind='injury' then
   if p_key<>'injury:'||floor(extract(epoch from t)/900)::bigint::text then return false; end if;
 else return false;
 end if;
 insert into hoop_private.workflow_dispatch_ledger(slot_key,kind,state) values(p_key,p_kind,'reserved') on conflict(slot_key) do nothing;
 get diagnostics n=row_count;
 return n=1;
end $$;
revoke all on function hoop_private.reserve_workflow_slot(text,text) from public,anon,authenticated;
-- Service entry points and dispatch reconciliation must be validated before activation.

-- Record only valid transitions from a previously reserved slot.
create function hoop_private.record_workflow_dispatch(p_key text,p_state text,p_run_id bigint default null)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if p_state is null or p_state not in ('accepted','uncertain','rejected') or (p_run_id is not null and (p_run_id<=0 or p_state<>'accepted')) then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(483172,9);
 update hoop_private.workflow_dispatch_ledger
 set state=p_state,github_run_id=p_run_id,updated_at=clock_timestamp()
 where slot_key=p_key and state='reserved';
 get diagnostics n=row_count;
 return n=1;
end $$;
revoke all on function hoop_private.record_workflow_dispatch(text,text,bigint) from public,anon,authenticated;

-- A completed GitHub run must match the immutable identifier.
-- Failure is terminal for this slot; publication verification is separate.
create function hoop_private.finish_workflow_dispatch(p_key text,p_run_id bigint,p_success boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if p_run_id is null or p_run_id<=0 or p_success is null then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(483172,9);
 update hoop_private.workflow_dispatch_ledger
 set state=case when p_success then 'completed' else 'rejected' end,updated_at=clock_timestamp()
 where slot_key=p_key and state='accepted' and github_run_id=p_run_id;
 get diagnostics n=row_count;
 return n=1;
end $$;
revoke all on function hoop_private.finish_workflow_dispatch(text,bigint,boolean) from public,anon,authenticated;
