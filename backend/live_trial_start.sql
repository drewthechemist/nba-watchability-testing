-- Operator-only bounded trial. Execute only during overlapping NBA games.
-- 60 dispatches maximum, 25-minute hard deadline, no reset of shared quota.
begin;
do $$ declare used integer; cap integer; begin
 if (select enabled from hoop_private.scheduler where id=1) or (select enabled or lease_until>clock_timestamp() from public.hoop_collector where id=1) then raise exception 'collector or scheduler already active'; end if;
 if (select count(*) from cron.job where jobname='hoop_live_dispatch')<>1 then raise exception 'expected one scheduler job'; end if;
 select case when day_utc=(now() at time zone 'UTC')::date then requests else 0 end,max_requests into used,cap from public.hoop_api_budget where id=1;
 if exists(select 1 from public.hoop_observation_control where id=1 and enabled and expires_at>clock_timestamp() and remaining>0) then raise exception 'archive already active'; end if;
 if cap-used<65 then raise exception 'insufficient shared budget'; end if;
 update public.hoop_collector set enabled=true,next_poll='-infinity',max_requests=least(10000,(case when day_utc=(now() at time zone 'UTC')::date then requests else 0 end)+60),momentum_enabled=false,momentum_history='{}'::jsonb where id=1;
 update public.hoop_observation_control set enabled=true,remaining=60,expires_at=clock_timestamp()+interval '25 minutes' where id=1;
 update hoop_private.scheduler set budget_pacing=false,enabled=true,remaining=60,expires_at=clock_timestamp()+interval '25 minutes',next_dispatch='-infinity',last_request=null where id=1;
 perform cron.alter_job((select jobid from cron.job where jobname='hoop_live_dispatch'),active:=true);
end $$;
commit;
select enabled,remaining,expires_at from hoop_private.scheduler where id=1;
