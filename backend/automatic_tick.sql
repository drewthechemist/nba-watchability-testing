-- Single candidate automated tick. No cron installation or activation.
-- Manual trials retain their separate dispatcher and must not run this job concurrently.
create function hoop_private.automatic_tick() returns text
language plpgsql security invoker set search_path='' as $$
declare cfg hoop_private.startup_control%rowtype; r text;
begin
 select * into cfg from hoop_private.startup_control where id=1 for update;
 if cfg.managed_active then
 r:=hoop_private.maintain_scheduled_live();
 if r not in ('operating','collector backoff') then perform hoop_private.finalize_transport_drain();return r;end if;
 else
 perform hoop_private.finalize_transport_drain();
 if not cfg.enabled then return 'disabled';end if;
 r:=hoop_private.start_scheduled_live();
 if r<>'armed' then return r;end if;
 end if;
 return hoop_private.dispatch_tick();
end;
$$;
revoke all on function hoop_private.automatic_tick() from public,anon,authenticated,service_role;
