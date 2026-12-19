-- Private research archive, independent of provider calls and public scoring.
-- Retain every distinct published game state and one synchronized player sample per 30s bucket.
create table if not exists hoop_private.research_game_samples(
 game_id bigint not null, observed_at timestamptz not null, model text not null,
 ranking jsonb not null, primary key(game_id,observed_at),
 check(octet_length(ranking::text)<=32768));
create index if not exists research_game_samples_time on hoop_private.research_game_samples(observed_at);
create table if not exists hoop_private.research_player_samples(
 game_id bigint not null, bucket timestamptz not null, observed_at timestamptz not null,
 box jsonb not null, primary key(game_id,bucket),
 check(octet_length(box::text)<=65536));
create index if not exists research_player_samples_time on hoop_private.research_player_samples(observed_at);
alter table hoop_private.research_game_samples enable row level security;
alter table hoop_private.research_player_samples enable row level security;
revoke all on hoop_private.research_game_samples,hoop_private.research_player_samples from public,anon,authenticated;
grant select,insert on hoop_private.research_game_samples,hoop_private.research_player_samples to service_role;
create or replace function hoop_private.archive_research_feed() returns trigger language plpgsql security invoker set search_path='' as $$
declare g jsonb; last_row jsonb; gid bigint;
begin
 if new.kind<>'live' or new.observed_at is null or new.observed_at<clock_timestamp()-interval '60 seconds' or new.observed_at>clock_timestamp()+interval '5 seconds' or jsonb_typeof(new.payload->'rankings') is distinct from 'array' or jsonb_array_length(new.payload->'rankings')>15 then return new; end if;
 if tg_op='UPDATE' then if new.observed_at<=old.observed_at then return new; end if; end if;
 for g in select value from jsonb_array_elements(new.payload->'rankings') loop
  if coalesce(g->>'game_id','') !~ '^[0-9]{1,15}$' or octet_length(g::text)>32768 then continue; end if;
  gid:=(g->>'game_id')::bigint;
  select ranking into last_row from hoop_private.research_game_samples where game_id=gid order by observed_at desc limit 1;
  if last_row is distinct from g then
   insert into hoop_private.research_game_samples values(gid,new.observed_at,coalesce(new.payload->>'model','unknown'),g) on conflict do nothing;
  end if;
 end loop;
 return new;
exception when others then raise warning 'research game archive failed: %',sqlstate; return new;
end $$;
create or replace function hoop_private.archive_research_players() returns trigger language plpgsql security invoker set search_path='' as $$
declare item record; b jsonb; at_time timestamptz;
begin
 if new.observed_at is null or new.observed_at is not distinct from old.observed_at or jsonb_typeof(new.history) is distinct from 'object' then return new; end if;
 for item in select key,value from jsonb_each(new.history) limit 15 loop
  b:=item.value->'current';
  if item.key !~ '^[0-9]{1,15}$' or b->>'game_id' is distinct from item.key or jsonb_typeof(b->'observed_at') is distinct from 'number' or jsonb_typeof(b->'players') is distinct from 'array' or jsonb_array_length(b->'players') not between 1 and 40 or octet_length(b::text)>65536 then continue; end if;
  at_time:=to_timestamp((b->>'observed_at')::double precision);
  if at_time<new.observed_at-interval '30 seconds' or at_time>new.observed_at+interval '2 seconds' then continue; end if;
  insert into hoop_private.research_player_samples values(item.key::bigint,date_bin(interval '30 seconds',at_time,'2000-01-01'::timestamptz),at_time,b) on conflict do nothing;
 end loop;
 return new;
exception when others then raise warning 'research player archive failed: %',sqlstate; return new;
end $$;
revoke execute on function hoop_private.archive_research_feed(),hoop_private.archive_research_players() from public,anon,authenticated;
grant execute on function hoop_private.archive_research_feed(),hoop_private.archive_research_players() to service_role;
drop trigger if exists research_archive_feed on public.hoop_feed;
create trigger research_archive_feed after insert or update on public.hoop_feed for each row execute function hoop_private.archive_research_feed();
drop trigger if exists research_archive_players on public.hoop_player_collector;
create trigger research_archive_players after update of observed_at on public.hoop_player_collector for each row execute function hoop_private.archive_research_players();
-- Keep a 30-day rolling research corpus; long-term exports are separate.
select cron.schedule('hoop_research_retention','17 11 * * *',$job$delete from hoop_private.research_game_samples where observed_at<now()-interval '30 days'; delete from hoop_private.research_player_samples where observed_at<now()-interval '30 days';$job$);
