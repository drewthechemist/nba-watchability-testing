-- Staged candidate entrypoint; does not create or activate a cron job.
-- Evaluate in priority order, at most one HTTP dispatch per tick.
create function hoop_private.dispatch_tick() returns text
language plpgsql security invoker set search_path='' as $$
declare r text;
begin
 r:=hoop_private.dispatch();
 if r='queued' then return 'score queued';end if;
 r:=hoop_private.dispatch_player();
 if r='queued' then return 'player queued';end if;
 r:=hoop_private.dispatch_play();
 if r='queued' then return 'play queued';end if;
 return 'idle';
end;
$$;
revoke all on function hoop_private.dispatch_tick() from public,anon,authenticated,service_role;
