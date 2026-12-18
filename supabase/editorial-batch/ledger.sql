-- Private editorial ledger. No publishing integration, no public data access.
create table if not exists hoop_private.milestone_alerts (
 game_id bigint not null check(game_id>0),
 player_id bigint not null check(player_id>0),
 milestone text not null check(milestone in ('points-50','points-60','points-70','points-80','points-100','assists-20','rebounds-30','threes-10','threes-15','blocks-10','steals-10','triple-double','quadruple-double')),
 stage text not null check(stage in ('watch','achieved')),
 first_seen timestamptz not null,
 last_seen timestamptz not null,
 event jsonb not null check(jsonb_typeof(event)='object'),
 primary key(game_id,player_id,milestone,stage),
 check(last_seen>=first_seen)
);
alter table hoop_private.milestone_alerts enable row level security;
revoke all on hoop_private.milestone_alerts from public,anon,authenticated;
grant select,insert,update on hoop_private.milestone_alerts to service_role;
create or replace function public.hoop_editorial_ingest(p_observed timestamptz,p_events jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if current_user <> 'service_role' then raise exception 'unauthorized' using errcode='42501'; end if;
 if p_observed is null or p_observed < clock_timestamp()-interval '90 seconds' or p_observed > clock_timestamp()+interval '5 seconds' or jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events)>200 then return 0; end if;
 -- Accept only events from the current successfully published live snapshot.
 if not exists(select 1 from public.hoop_feed where kind='live' and observed_at=p_observed) then return 0; end if;
 insert into hoop_private.milestone_alerts(game_id,player_id,milestone,stage,first_seen,last_seen,event)
 select distinct on (e.game_id,e.player_id,e.milestone,e.stage) e.game_id,e.player_id,e.milestone,e.stage,e.observed_at,e.observed_at,e.raw
 from (select (j->>'game_id')::bigint game_id,(j->>'player_id')::bigint player_id,j->>'milestone' milestone,j->>'stage' stage,(j->>'observed_at')::timestamptz observed_at,j raw from jsonb_array_elements(p_events) j) e
 where e.observed_at between p_observed-interval '35 seconds' and p_observed+interval '5 seconds'
 and length(e.raw->>'draft') between 1 and 600
 order by e.game_id,e.player_id,e.milestone,e.stage,e.observed_at desc
 on conflict(game_id,player_id,milestone,stage) do update set last_seen=excluded.last_seen,event=excluded.event
 where excluded.last_seen>hoop_private.milestone_alerts.last_seen;
 get diagnostics n=row_count;
 return n;
end;
$$;
revoke all on function public.hoop_editorial_ingest(timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.hoop_editorial_ingest(timestamptz,jsonb) to service_role;
