begin;
do $$ begin
 if has_function_privilege('anon','public.hoop_publish_pair(jsonb,jsonb)','execute') or has_function_privilege('authenticated','public.hoop_publish_pair(jsonb,jsonb)','execute') then raise exception 'public publication access'; end if;
end $$;
set local role service_role;
do $$
declare at timestamptz:=clock_timestamp(); p jsonb; r jsonb; result jsonb;
begin
 p:=jsonb_build_object('captured_at',at,'date',(at at time zone 'America/New_York')::date,'model','v0.4','predictions','[]'::jsonb);
 r:=jsonb_build_object('captured_at',at,'model','replay-v0.1','predictions','[]'::jsonb);
 result:=public.hoop_publish_pair(p,r);
 if result<>'{"pregame_updated":1,"replay_updated":1}'::jsonb then raise exception 'paired publish failed'; end if;
 if public.hoop_publish_pair(p,r)<>'{"pregame_updated":0,"replay_updated":0}'::jsonb then raise exception 'duplicate publication'; end if;
 begin
  perform public.hoop_publish_pair(p,r||jsonb_build_object('captured_at',at-interval '1 second'));
  raise exception 'mismatched pair accepted';
 exception when raise_exception then
  if sqlerrm<>'invalid paired feed' then raise; end if;
 end;
 -- Simulate an existing newer replay; a stale pair must not advance pregame alone.
 update public.hoop_feed set observed_at=at+interval '2 seconds' where kind='replay';
 if public.hoop_publish_pair(p||jsonb_build_object('captured_at',at+interval '1 second'),r||jsonb_build_object('captured_at',at+interval '1 second'))<>'{"pregame_updated":0,"replay_updated":0}'::jsonb then raise exception 'partial stale pair accepted'; end if;
 if (select observed_at from public.hoop_feed where kind='pregame')<>at then raise exception 'pregame advanced alone'; end if;
 update public.hoop_feed set observed_at=at where kind='replay';
 if (select count(*) from public.hoop_feed where kind in ('pregame','replay') and observed_at=at)<>2 then raise exception 'pair lost'; end if;
end $$;
rollback;
select 'PASS: paired publication, duplicate protection and access restrictions' as result;
