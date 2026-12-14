-- Clear only completed transport IDs while fully stopped. Durable completion is represented
-- by the cleared pointer; absence of a response never establishes completion.
create function hoop_private.finalize_transport_drain() returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from hoop_private.startup_control where id=1 for update;
 perform 1 from hoop_private.scheduler where id=1 for update;
 perform 1 from hoop_private.player_scheduler where id=1 for update;
 perform 1 from hoop_private.play_scheduler where id=1 for update;
 perform 1 from public.hoop_collector where id=1 for update;
 perform 1 from public.hoop_player_collector where id=1 for update;
 perform 1 from public.hoop_play_collector where id=1 for update;
 if exists(select 1 from hoop_private.scheduler where enabled)
 or exists(select 1 from hoop_private.player_scheduler where enabled)
 or exists(select 1 from hoop_private.play_scheduler where enabled)
 or exists(select 1 from public.hoop_collector where enabled or token is not null or lease_until>clock_timestamp())
 or exists(select 1 from public.hoop_player_collector where enabled or token is not null or lease_until>clock_timestamp())
 or exists(select 1 from public.hoop_play_collector where enabled or token is not null or lease_until>clock_timestamp()) then return false;end if;
 update hoop_private.scheduler s set last_request=null where id=1 and last_request is not null
 and exists(select 1 from net._http_response r where r.id=s.last_request)
 and not exists(select 1 from net.http_request_queue q where q.id=s.last_request);
 update hoop_private.player_scheduler s set last_request=null where id=1 and last_request is not null
 and exists(select 1 from net._http_response r where r.id=s.last_request)
 and not exists(select 1 from net.http_request_queue q where q.id=s.last_request);
 update hoop_private.play_scheduler s set last_request=null where id=1 and last_request is not null
 and exists(select 1 from net._http_response r where r.id=s.last_request)
 and not exists(select 1 from net.http_request_queue q where q.id=s.last_request);
 return not exists(select 1 from hoop_private.scheduler where last_request is not null)
 and not exists(select 1 from hoop_private.player_scheduler where last_request is not null)
 and not exists(select 1 from hoop_private.play_scheduler where last_request is not null);
end;
$$;
revoke all on function hoop_private.finalize_transport_drain() from public,anon,authenticated,service_role;
