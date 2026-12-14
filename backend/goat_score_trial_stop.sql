-- Run after trial completion or to abort immediately. Does not reset counters or raise budget.
begin;
do $stop$ declare j bigint;begin
 if not exists(select 1 from hoop_private.startup_control where id=1 and not enabled and not managed_active) then raise exception 'not a manual trial';end if;
 select jobid into strict j from cron.job where jobname='hoop_live_dispatch' and command in ('select hoop_private.dispatch();','select hoop_private.dispatch_tick();');
 perform hoop_private.stop_all_live();
 perform cron.alter_job(job_id:=j,schedule:='5 seconds',command:='select hoop_private.automatic_tick();',active:=false);
perform hoop_private.finalize_transport_drain();
end $stop$;
commit;

-- If false, re-run this read/write owner-only finalizer after the pending response arrives.
select hoop_private.finalize_transport_drain() as transport_drained;
