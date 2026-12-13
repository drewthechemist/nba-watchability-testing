begin;
do $$ declare t timestamptz:=clock_timestamp(); begin
 if has_table_privilege('anon','public.hoop_live_observations','select') or has_table_privilege('authenticated','public.hoop_observation_control','update') then raise exception 'public access'; end if;
 insert into public.hoop_feed(kind,observed_at,payload) values('live',t,'{"model":"test","rankings":[]}') on conflict(kind) do update set observed_at=excluded.observed_at,payload=excluded.payload;
 if exists(select 1 from public.hoop_live_observations) then raise exception 'disabled capture'; end if;
 update public.hoop_observation_control set enabled=true,remaining=2,expires_at=clock_timestamp()+interval '1 minute';
 update public.hoop_feed set observed_at=t+interval '1 second' where kind='live';
 update public.hoop_feed set observed_at=t+interval '2 seconds' where kind='live';
 update public.hoop_feed set observed_at=t+interval '3 seconds' where kind='live';
 if (select count(*) from public.hoop_live_observations)<>2 then raise exception 'capture cap failure'; end if;
 if (select remaining from public.hoop_observation_control where id=1)<>0 then raise exception 'remaining mismatch'; end if;
 if (select observed_at from public.hoop_feed where kind='live')<>t+interval '3 seconds' then raise exception 'feed interrupted'; end if;
 update public.hoop_observation_control set remaining=1,expires_at=clock_timestamp()-interval '1 second';
 update public.hoop_feed set observed_at=t+interval '4 seconds' where kind='live';
 if (select count(*) from public.hoop_live_observations)<>2 then raise exception 'expiry failure'; end if;
end $$;
rollback;
select 'PASS: private live archive disabled by default, bounded and expiration enforced' as result;
