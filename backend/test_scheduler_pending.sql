-- Hosted-only rollback test; no HTTP requests are queued.
begin;
do $$ begin
 update hoop_private.scheduler set enabled=true,remaining=2,expires_at=clock_timestamp()+interval '5 minutes',next_dispatch=clock_timestamp()-interval '1 second',last_request=-1 where id=1;
 update public.hoop_collector set enabled=true,lease_until='-infinity',next_poll='-infinity' where id=1;
 if hoop_private.dispatch()<>'pending response' then raise exception 'pending HTTP not protected'; end if;
 if (select remaining from hoop_private.scheduler where id=1)<>2 then raise exception 'pending HTTP consumed quota'; end if;
 update hoop_private.scheduler set remaining=0 where id=1;
 if hoop_private.dispatch()<>'draining' then raise exception 'last pending HTTP not protected'; end if;
 update hoop_private.scheduler set next_dispatch=clock_timestamp()-interval '60 seconds' where id=1;
 if hoop_private.dispatch()<>'exhausted' then raise exception 'drain timeout failed'; end if;
 if (select enabled from public.hoop_collector where id=1) then raise exception 'collector did not stop'; end if;
end $$;
rollback;
select 'PASS: pending response, quota preservation, final drain timeout' as result;
