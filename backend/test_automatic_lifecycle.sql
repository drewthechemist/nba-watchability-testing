-- Isolated PostgreSQL fixture only. Never run on hosted Supabase.
begin;
do $test$
declare t timestamptz:=clock_timestamp(); d date:=(t at time zone 'America/New_York')::date;
 f timestamptz; l timestamptz; rid bigint; n bigint; feed_before jsonb; r text;
begin
 if to_regclass('net.mock_requests') is null then raise exception 'mock transport required';end if;
 select count(*) into n from net.mock_requests;
 select payload into feed_before from public.hoop_feed where kind='live';
 update hoop_private.startup_control set enabled=true where id=1;
 update public.hoop_api_budget set admission_profile='trial',max_requests=1800,requests=218,day_utc=(t at time zone 'UTC')::date where id=1;
 f:=greatest((d+time '00:00') at time zone 'America/New_York',t-interval '1 minute');
 l:=greatest(f,least(t+interval '1 hour',(((d+1)+time '00:00') at time zone 'America/New_York')-interval '1 microsecond'));
 perform hoop_private.publish_plan(d,t,f,l,1);
 r:=hoop_private.automatic_tick();
 if r<>'score queued' then raise exception 'startup: %',r;end if;
 select last_request into rid from hoop_private.scheduler where id=1;
 update hoop_private.scheduler set next_dispatch=clock_timestamp()-interval '1 second' where id=1;
 if hoop_private.automatic_tick()<>'idle' or (select count(*) from net.mock_requests)<>n+1 then raise exception 'pending overlap';end if;
 insert into net._http_response values(rid,503,false,null);
 if hoop_private.automatic_tick()<>'idle' then raise exception 'failure dispatch';end if;
 if not exists(select 1 from hoop_private.scheduler where id=1 and last_request is null and next_dispatch>clock_timestamp()+interval '55 seconds') then raise exception 'missing transport backoff';end if;
 if hoop_private.automatic_tick()<>'idle' or (select count(*) from net.mock_requests)<>n+1 then raise exception 'backoff bypass';end if;
 update hoop_private.scheduler set next_dispatch=clock_timestamp()-interval '1 second' where id=1;
 if hoop_private.automatic_tick()<>'score queued' then raise exception 'recovery not dispatched';end if;
 select last_request into rid from hoop_private.scheduler where id=1;
 insert into net._http_response values(rid,200,false,null);
 update hoop_private.startup_control set enabled=false where id=1;
 if hoop_private.automatic_tick()<>'stopped' then raise exception 'master switch ignored';end if;
 if exists(select 1 from public.hoop_collector where enabled or token is not null or lease_until>clock_timestamp()) or exists(select 1 from hoop_private.scheduler where enabled) or exists(select 1 from public.hoop_player_collector where enabled) or exists(select 1 from public.hoop_play_collector where enabled) or exists(select 1 from hoop_private.player_scheduler where enabled) or exists(select 1 from hoop_private.play_scheduler where enabled) or exists(select 1 from public.hoop_observation_control where enabled) then raise exception 'incomplete shutdown';end if;
 if hoop_private.automatic_tick()<>'disabled' or (select count(*) from net.mock_requests)<>n+2 then raise exception 'post-shutdown dispatch';end if;
 if (select requests from public.hoop_api_budget where id=1)<>218 or (select payload from public.hoop_feed where kind='live') is distinct from feed_before then raise exception 'budget or feed changed';end if;
end $test$;
rollback;
select 'PASS: automatic lifecycle, pending fence, transport failure, backoff, recovery, kill switch and preservation';
