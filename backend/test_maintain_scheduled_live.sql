begin;
do $$ begin
 if hoop_private.maintain_scheduled_live()<>'unmanaged' then raise exception 'manual session not isolated';end if;
 update hoop_private.startup_control set enabled=true,managed_active=true,last_started=(now() at time zone 'America/New_York')::date;
 update hoop_private.scheduler set enabled=true,expires_at=clock_timestamp()+interval '10 minutes';
 update public.hoop_collector set enabled=true,failures=2;
 if hoop_private.maintain_scheduled_live()<>'collector backoff' then raise exception 'temporary failures stopped session';end if;
 update public.hoop_collector set failures=0;
 if hoop_private.maintain_scheduled_live()<>'operating' then raise exception 'recovery not recognized';end if;
 update hoop_private.scheduler set expires_at=clock_timestamp()-interval '1 second';
 if hoop_private.maintain_scheduled_live()<>'stopped' then raise exception 'deadline ignored';end if;
 if (select enabled from public.hoop_collector where id=1) then raise exception 'collector still active';end if;
 if hoop_private.maintain_scheduled_live()<>'unmanaged' then raise exception 'shutdown not idempotent';end if;
end $$;
rollback;
select 'PASS: scheduled maintenance, backoff, recovery and deadline shutdown';
