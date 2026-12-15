-- Restricted RPC adapter. Apply only after ledger.sql.
-- Explicit grants and invoker functions; no new security definer.
grant usage on schema hoop_private to service_role;
grant select on hoop_private.workflow_dispatch_control to service_role;
grant select,insert,update on hoop_private.workflow_dispatch_ledger to service_role;
grant execute on function hoop_private.reserve_workflow_slot(text,text),hoop_private.record_workflow_dispatch(text,text,bigint),hoop_private.finish_workflow_dispatch(text,bigint,boolean) to service_role;
create function public.hoop_scheduler_enabled() returns boolean language sql security invoker set search_path='' as $$
 select coalesce((select enabled from hoop_private.workflow_dispatch_control where id=1),false)
$$;
create function public.hoop_scheduler_active() returns jsonb language sql security invoker set search_path='' as $$
 select to_jsonb(l) from hoop_private.workflow_dispatch_ledger l where state in ('reserved','accepted','uncertain') order by claimed_at limit 1
$$;
create function public.hoop_scheduler_reserve(p_key text,p_kind text) returns boolean language sql security invoker set search_path='' as $$
 select hoop_private.reserve_workflow_slot(p_key,p_kind)
$$;
create function public.hoop_scheduler_record(p_key text,p_state text,p_run_id bigint) returns boolean language sql security invoker set search_path='' as $$
 select hoop_private.record_workflow_dispatch(p_key,p_state,p_run_id)
$$;
create function public.hoop_scheduler_finish(p_key text,p_run_id bigint,p_success boolean) returns boolean language sql security invoker set search_path='' as $$
 select hoop_private.finish_workflow_dispatch(p_key,p_run_id,p_success)
$$;
create function public.hoop_scheduler_pregame() returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('date',payload->'date','captured_at',payload->'captured_at','complete_remaining_slate',payload->'complete_remaining_slate','model',payload->'model') from public.hoop_feed where kind='pregame'
$$;
-- Evaluate only current-day, complete, recognized feeds. The existing Python
-- injury workflow still performs authoritative validation before any provider call.
create function public.hoop_scheduler_injury_due() returns boolean language plpgsql security invoker set search_path='' as $$
declare p jsonb; r jsonb; t timestamptz:=clock_timestamp(); tip timestamptz; observed timestamptz; seconds_left double precision; threshold integer; due boolean:=false;
begin
 select payload into p from public.hoop_feed where kind='pregame';
 if p is null or p->>'date' is distinct from to_char(t at time zone 'America/New_York','YYYY-MM-DD') or p->'complete_remaining_slate' is distinct from 'true'::jsonb or coalesce(p->>'model','') not in ('v0.4','v0.4-star-v2') or jsonb_typeof(p->'predictions') is distinct from 'array' or jsonb_array_length(p->'predictions')>30 then return false; end if;
 for r in select value from jsonb_array_elements(p->'predictions') loop
  tip:=(r->>'tipoff')::timestamptz; observed:=(r->>'injury_observed_at')::timestamptz;
  if tip is null or observed is null or not isfinite(tip) or not isfinite(observed) or observed>t or observed>=tip then return false; end if;
  seconds_left:=extract(epoch from tip-t);
  if seconds_left<=0 then continue; end if;
  threshold:=case when seconds_left<=3600 then 900 when seconds_left<=10800 then 1800 when seconds_left<=21600 then 3600 else 7200 end;
  if extract(epoch from t-observed)>=threshold then due:=true; end if;
 end loop;
 return due;
exception when data_exception then return false;
end $$;
revoke all on function public.hoop_scheduler_enabled(),public.hoop_scheduler_active(),public.hoop_scheduler_reserve(text,text),public.hoop_scheduler_record(text,text,bigint),public.hoop_scheduler_finish(text,bigint,boolean),public.hoop_scheduler_pregame(),public.hoop_scheduler_injury_due() from public,anon,authenticated;
grant execute on function public.hoop_scheduler_enabled(),public.hoop_scheduler_active(),public.hoop_scheduler_reserve(text,text),public.hoop_scheduler_record(text,text,bigint),public.hoop_scheduler_finish(text,bigint,boolean),public.hoop_scheduler_pregame(),public.hoop_scheduler_injury_due() to service_role;
