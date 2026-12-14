-- Offline mock transport only.
begin;
do $test$
begin
 if to_regclass('net.mock_requests') is null then raise exception 'mock required';end if;
 perform hoop_private.stop_all_live();
 update hoop_private.scheduler set last_request=900001 where id=1;
 update hoop_private.player_scheduler set last_request=900002 where id=1;
 update hoop_private.play_scheduler set last_request=900003 where id=1;
 insert into net._http_response values(900001,200,false,null),(900002,503,false,null);
 if hoop_private.finalize_transport_drain() then raise exception 'unresolved request cleared';end if;
 if exists(select 1 from hoop_private.scheduler where last_request is not null) or exists(select 1 from hoop_private.player_scheduler where last_request is not null) then raise exception 'completed pointers retained';end if;
 delete from net._http_response where id in (900001,900002);
 if (select last_request from hoop_private.play_scheduler where id=1)<>900003 then raise exception 'missing response treated as completed';end if;
 insert into net._http_response values(900003,200,false,null);
 insert into net.http_request_queue values(900003);
 if hoop_private.finalize_transport_drain() then raise exception 'queued request cleared despite response';end if;
 delete from net.http_request_queue where id=900003;
 update public.hoop_play_collector set enabled=true where id=1;
 if hoop_private.finalize_transport_drain() then raise exception 'active collector drain allowed';end if;
 perform hoop_private.stop_all_live();
 if not hoop_private.finalize_transport_drain() then raise exception 'verified drain failed';end if;
 delete from net._http_response where id=900003;
 if not hoop_private.finalize_transport_drain() then raise exception 'response expiry broke verified drain';end if;
 if has_function_privilege('anon','hoop_private.finalize_transport_drain()','execute') or has_function_privilege('authenticated','hoop_private.finalize_transport_drain()','execute') or has_function_privilege('service_role','hoop_private.finalize_transport_drain()','execute') then raise exception 'unexpected execute privilege';end if;
end $test$;
rollback;
select 'PASS: verified transport completion survives response expiry';
