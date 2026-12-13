-- Disposable database after bootstrap and collector_hardening.
begin;
set local role service_role;
do $$
declare t uuid:='00000000-0000-0000-0000-000000000003'; stamp timestamptz; i integer; seconds integer;
begin
 update public.hoop_collector set enabled=true,requests=0,max_requests=20,failures=0,next_poll=clock_timestamp(),lease_until='-infinity' where id=1;
 if not public.hoop_claim(t) then raise exception 'claim'; end if;
 stamp:=clock_timestamp();
 if not public.hoop_finish_v2(t,stamp,'{}',15,true,'{"fresh":[]}') then raise exception 'publish'; end if;
 update public.hoop_collector set next_poll=clock_timestamp() where id=1;
 if not public.hoop_claim(t) then raise exception 'claim stale'; end if;
 if not public.hoop_finish_v2(t,stamp-interval '1 second','{"old":true}',15,true,'{"stale":[]}') then raise exception 'finish stale'; end if;
 if not exists(select 1 from public.hoop_collector where momentum_history='{"fresh":[]}'::jsonb) then raise exception 'stale history overwritten'; end if;
 for i in 1..6 loop
  update public.hoop_collector set next_poll=clock_timestamp() where id=1;
  if not public.hoop_claim(t) then raise exception 'claim failure'; end if;
  if not public.hoop_finish_v2(t,clock_timestamp(),null,60,false,'{}') then raise exception 'finish failure'; end if;
  select round(extract(epoch from next_poll-clock_timestamp())) into seconds from public.hoop_collector where id=1;
  if seconds<>least(900,60*(1<<least(4,i-1))) then raise exception 'incorrect backoff %',seconds; end if;
  if not exists(select 1 from public.hoop_feed where observed_at=stamp) then raise exception 'failure changed feed'; end if;
 end loop;
 update public.hoop_collector set next_poll=clock_timestamp() where id=1;
 if not public.hoop_claim(t) then raise exception 'claim recovery'; end if;
 if not public.hoop_finish_v2(t,clock_timestamp(),'{}',15,true,'{}') then raise exception 'recover'; end if;
 if not exists(select 1 from public.hoop_collector where failures=0 and momentum_history='{}') then raise exception 'recovery not reset'; end if;
end $$;
rollback;
select 'PASS: exponential backoff, recovery, stale history fencing' as result;
