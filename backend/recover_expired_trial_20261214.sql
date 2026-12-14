-- ONE-TIME operator recovery for the stopped Dec 14 01:44 UTC trial only.
-- Prior trial shutdown verification recorded all three final responses HTTP 200.
-- Retained function logs corroborate last HTTP 200 responses: score 01:51:48.298,
-- player 01:50:17.224, play 01:48:17.574 UTC. Logs do not carry pg_net request IDs.
-- This is an explicit quiescent recovery, NOT a fabricated response or general bypass.
-- Require exact known pointers, exact expiry, elapsed > 8 hours, fully stopped and empty queue.
begin;
lock table hoop_private.startup_control,hoop_private.scheduler,hoop_private.player_scheduler,hoop_private.play_scheduler,public.hoop_collector,public.hoop_player_collector,public.hoop_play_collector,public.hoop_observation_control in share row exclusive mode;
do $recover$
begin
 if clock_timestamp()<timestamptz '2026-12-14 09:54:45.650322+00' then raise exception 'quarantine period not elapsed';end if;
 if exists(select 1 from hoop_private.startup_control where enabled or managed_active) or exists(select 1 from cron.job where active and jobname like 'hoop%') or exists(select 1 from net.http_request_queue) or exists(select 1 from public.hoop_observation_control where enabled)
 or exists(select 1 from public.hoop_collector where enabled or token is not null or lease_until>clock_timestamp())
 or exists(select 1 from public.hoop_player_collector where enabled or token is not null or lease_until>clock_timestamp())
 or exists(select 1 from public.hoop_play_collector where enabled or token is not null or lease_until>clock_timestamp()) then raise exception 'not quiescent';end if;
 if not exists(select 1 from hoop_private.scheduler where id=1 and not enabled and last_request=1058 and expires_at=timestamptz '2026-12-14 01:54:45.650322+00')
 or not exists(select 1 from hoop_private.player_scheduler where id=1 and not enabled and last_request=1040 and expires_at=timestamptz '2026-12-14 01:54:45.650322+00')
 or not exists(select 1 from hoop_private.play_scheduler where id=1 and not enabled and last_request=1007 and expires_at=timestamptz '2026-12-14 01:54:45.650322+00') then raise exception 'unexpected trial references';end if;
 update hoop_private.scheduler set last_request=null where id=1 and last_request=1058;
 update hoop_private.player_scheduler set last_request=null where id=1 and last_request=1040;
 update hoop_private.play_scheduler set last_request=null where id=1 and last_request=1007;
 if not hoop_private.finalize_transport_drain() then raise exception 'drain not complete';end if;
end $recover$;
commit;
select hoop_private.finalize_transport_drain() drained,(select requests from public.hoop_api_budget where id=1) requests;
