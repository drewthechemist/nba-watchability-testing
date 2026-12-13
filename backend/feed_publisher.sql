-- Only callable by service_role; the dedicated publisher validates complete contracts.
create or replace function public.hoop_publish_pair(p_pregame jsonb,p_replay jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p_at timestamptz; r_at timestamptz; p_count int; r_count int;
begin
 p_at:=(p_pregame->>'captured_at')::timestamptz;
 r_at:=(p_replay->>'captured_at')::timestamptz;
 if p_at is null or r_at is null or p_at<>r_at or p_at>clock_timestamp()+interval '5 seconds'
 or p_at<clock_timestamp()-interval '24 hours' or p_pregame->>'model' is distinct from 'v0.4'
 or p_replay->>'model' is distinct from 'replay-v0.1'
 or p_pregame->>'date' is distinct from ((clock_timestamp() at time zone 'America/New_York')::date)::text
 then raise exception 'invalid paired feed'; end if;
 -- Serialize paired publishers and do not advance either feed if one is newer.
 perform pg_catalog.pg_advisory_xact_lock(483172,1);
 if exists(select 1 from public.hoop_feed where kind in ('pregame','replay') and observed_at>p_at)
 then return jsonb_build_object('pregame_updated',0,'replay_updated',0); end if;
 insert into public.hoop_feed(kind,observed_at,payload) values('pregame',p_at,p_pregame)
 on conflict(kind) do update set observed_at=excluded.observed_at,payload=excluded.payload
 where public.hoop_feed.observed_at<excluded.observed_at;
 get diagnostics p_count=row_count;
 insert into public.hoop_feed(kind,observed_at,payload) values('replay',r_at,p_replay)
 on conflict(kind) do update set observed_at=excluded.observed_at,payload=excluded.payload
 where public.hoop_feed.observed_at<excluded.observed_at;
 get diagnostics r_count=row_count;
 return jsonb_build_object('pregame_updated',p_count,'replay_updated',r_count);
end;
$$;
revoke all on function public.hoop_publish_pair(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.hoop_publish_pair(jsonb,jsonb) to service_role;
