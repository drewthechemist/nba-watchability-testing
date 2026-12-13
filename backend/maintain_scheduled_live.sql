-- Inert maintenance function; never installs cron or starts collection.
-- Only touches sessions explicitly marked as automatically started.
create function hoop_private.maintain_scheduled_live() returns text
language plpgsql security invoker set search_path='' as $$
declare cfg hoop_private.startup_control%rowtype; s hoop_private.scheduler%rowtype; c public.hoop_collector%rowtype;
begin
 select * into cfg from hoop_private.startup_control where id=1 for update;
 select * into s from hoop_private.scheduler where id=1 for update;
 perform 1 from hoop_private.player_scheduler where id=1 for update;
 perform 1 from hoop_private.play_scheduler where id=1 for update;
 select * into c from public.hoop_collector where id=1 for update;
 if not cfg.managed_active then return 'unmanaged';end if;
 if not s.enabled and not c.enabled and not exists(select 1 from hoop_private.player_scheduler where enabled)
 and not exists(select 1 from hoop_private.play_scheduler where enabled)
 and not exists(select 1 from public.hoop_player_collector where enabled)
 and not exists(select 1 from public.hoop_play_collector where enabled) then
 update hoop_private.startup_control set managed_active=false where id=1;
 return 'standby';end if;
 if not cfg.enabled or s.expires_at<=clock_timestamp() or not s.enabled or not c.enabled then
 perform hoop_private.stop_all_live();
 update hoop_private.startup_control set managed_active=false where id=1;
 return 'stopped';
 end if;
 if c.failures>0 then return 'collector backoff';end if;
 return 'operating';
end;
$$;
revoke all on function hoop_private.maintain_scheduled_live() from public,anon,authenticated,service_role;
