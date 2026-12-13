-- Inert daily controller. No cron job is installed here.
create table hoop_private.daily_control (
 id integer primary key check(id=1),
 enabled boolean not null default false,
 last_started date,
 daily_dispatch_cap integer not null default 1500 check(daily_dispatch_cap between 1 and 1500)
);
insert into hoop_private.daily_control(id) values(1);
alter table hoop_private.daily_control enable row level security;
revoke all on hoop_private.daily_control from public,anon,authenticated,service_role;
-- Eastern noon-to-4am window; date assigned to the preceding afternoon after midnight.
-- No catch-up outside this window. One start per service day, even after exhaustion.
create function hoop_private.service_day(t timestamptz) returns date
language sql stable security invoker set search_path='' as $$
 select case when (t at time zone 'America/New_York')::time >= time '12:00' then (t at time zone 'America/New_York')::date
 when (t at time zone 'America/New_York')::time < time '04:00' then (t at time zone 'America/New_York')::date-1
 else null end;
$$;
create function hoop_private.daily_start() returns text
language plpgsql security invoker set search_path='' as $$
declare d hoop_private.daily_control%rowtype; s hoop_private.scheduler%rowtype; c public.hoop_collector%rowtype; today date; cutoff timestamptz;
begin
 select * into d from hoop_private.daily_control where id=1 for update;
 if not d.enabled then return 'disabled'; end if;
 today:=hoop_private.service_day(clock_timestamp());
 if today is null then return 'outside window'; end if;
 if d.last_started=today then return 'already started'; end if;
 select * into s from hoop_private.scheduler where id=1 for update;
 select * into c from public.hoop_collector where id=1 for update;
 if s.enabled or c.enabled or c.lease_until>clock_timestamp() then return 'busy'; end if;
 if (select count(*) from cron.job where jobname='hoop_live_dispatch')<>1 then return 'dispatcher missing'; end if;
 cutoff:=((today+1)+time '04:00') at time zone 'America/New_York';
 update public.hoop_collector set enabled=true,next_poll='-infinity',max_requests=1800,momentum_enabled=false,momentum_history='{}'::jsonb where id=1;
 update hoop_private.scheduler set enabled=true,remaining=d.daily_dispatch_cap,expires_at=cutoff,next_dispatch='-infinity',last_request=null where id=1;
 update hoop_private.daily_control set last_started=today where id=1;
 perform cron.alter_job((select jobid from cron.job where jobname='hoop_live_dispatch'),active:=true);
 return 'started';
end;
$$;
revoke all on function hoop_private.service_day(timestamptz),hoop_private.daily_start() from public,anon,authenticated,service_role;
