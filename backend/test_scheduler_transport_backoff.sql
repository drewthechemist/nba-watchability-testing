-- Hosted rollback test; no actual HTTP dispatch.
begin;
do $$ begin
 insert into net._http_response(id,status_code,timed_out,error_msg) values(-900001,503,false,null);
 update hoop_private.scheduler set enabled=true,remaining=5,expires_at=clock_timestamp()+interval '5 minutes',next_dispatch=clock_timestamp()-interval '1 second',last_request=-900001 where id=1;
 update public.hoop_collector set enabled=true,next_poll='-infinity',lease_until='-infinity' where id=1;
 if hoop_private.dispatch()<>'transport backoff' then raise exception 'transport failure not backed off'; end if;
 if (select remaining from hoop_private.scheduler where id=1)<>5 then raise exception 'backoff consumed dispatch allocation'; end if;
 if (select last_request is not null or next_dispatch<clock_timestamp()+interval '55 seconds' from hoop_private.scheduler where id=1) then raise exception 'incorrect backoff state'; end if;
 if hoop_private.dispatch()<>'throttled' then raise exception 'premature retry'; end if;
end $$;
rollback;
select 'PASS: transport error backoff and quota preservation' as result;
