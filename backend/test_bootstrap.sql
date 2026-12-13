-- Isolated disposable PostgreSQL only.
begin;
do $$
begin
  if has_function_privilege('anon','public.hoop_context(uuid)','EXECUTE') or has_function_privilege('authenticated','public.hoop_finish_v2(uuid,timestamptz,jsonb,integer,boolean,jsonb)','EXECUTE') then raise exception 'Momentum RPC exposed'; end if;
  if has_table_privilege('anon','public.hoop_feed','INSERT') or has_table_privilege('authenticated','public.hoop_feed','UPDATE') or has_table_privilege('anon','public.hoop_collector','SELECT') or has_function_privilege('anon','public.hoop_claim(uuid)','EXECUTE') then
    raise exception 'Unexpected public privilege';
  end if;
end $$;
set role service_role;
do $$
declare
  a uuid := '00000000-0000-0000-0000-000000000001';
  b uuid := '00000000-0000-0000-0000-000000000002';
begin
  if public.hoop_claim(a) then raise exception 'Disabled collector claimed'; end if;
  update public.hoop_collector set enabled=true,max_requests=2 where id=1;
  if not public.hoop_claim(a) then raise exception 'Claim failed'; end if;
  if public.hoop_claim(b) then raise exception 'Duplicate claim'; end if;
  if public.hoop_finish(b,now(),'{}',15,true) then raise exception 'Wrong token accepted'; end if;
  if public.hoop_context(b) is not null then raise exception 'Foreign lease context'; end if;
  if (public.hoop_context(a)->>'enabled')::boolean is distinct from false then raise exception 'Momentum must default disabled'; end if;
  if not public.hoop_finish_v2(a,now(),'{"rankings":[]}',15,true,'{"1":[{"at":1,"t":2,"a":3,"b":4}]}') then raise exception 'Publish failed'; end if;
  if public.hoop_finish_v2(a,now(),'{}',15,true,'{}') then raise exception 'Expired token reused'; end if;
  if public.hoop_claim(b) then raise exception 'Delay ignored'; end if;
  update public.hoop_collector set next_poll=now() where id=1;
  if not public.hoop_claim(b) then raise exception 'Second claim failed'; end if;
  if not ((public.hoop_context(b)->'history') ? '1') then raise exception 'Momentum history lost'; end if;
  if not public.hoop_finish(b,now()-interval '1 hour','{"old":true}',15,true) then raise exception 'Finish failed'; end if;
  if exists(select 1 from public.hoop_feed where payload ? 'old') then raise exception 'Older snapshot replaced newer'; end if;
  update public.hoop_collector set next_poll=now() where id=1;
  if public.hoop_claim(a) then raise exception 'Budget ignored'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  if (select count(*) from public.hoop_feed)<>1 then raise exception 'Public feed read failed'; end if;
end $$;
reset role;
rollback;
select 'PASS: collector isolation, lease, budget, freshness and public read' as result;
