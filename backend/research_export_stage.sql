-- Durable database-side export staging. Never delete unexported observations.
create table if not exists hoop_private.research_export_batches(
 slate_date date not null, game_id bigint not null, dataset text not null check(dataset in ('game','player')),
 record_count integer not null check(record_count>0), payload jsonb not null, sha256 text not null,
 created_at timestamptz not null default now(), primary key(slate_date,game_id,dataset),
 check(jsonb_typeof(payload)='array' and jsonb_array_length(payload)=record_count),
 check(sha256=encode(extensions.digest(payload::text,'sha256'),'hex')));
alter table hoop_private.research_export_batches enable row level security;
revoke all on hoop_private.research_export_batches from public,anon,authenticated;
grant select on hoop_private.research_export_batches to service_role;
create or replace function hoop_private.research_export_stage() returns jsonb language plpgsql security invoker set search_path='' as $$
declare n integer; p integer;
begin
 -- Basketball service date rolls at 5am Eastern.
 insert into hoop_private.research_export_batches(slate_date,game_id,dataset,record_count,payload,sha256)
 select d,game_id,'game',cnt,rows,encode(extensions.digest(rows::text,'sha256'),'hex')
 from (select ((observed_at at time zone 'America/New_York')-interval '5 hours')::date d,game_id,count(*)::int cnt,jsonb_agg(to_jsonb(s) order by observed_at) rows from hoop_private.research_game_samples s where observed_at < ((date_trunc('day',(now() at time zone 'America/New_York')-interval '5 hours')+interval '5 hours') at time zone 'America/New_York') group by 1,2) x
 on conflict(slate_date,game_id,dataset) do nothing;
 get diagnostics n=row_count;
 insert into hoop_private.research_export_batches(slate_date,game_id,dataset,record_count,payload,sha256)
 select d,game_id,'player',cnt,rows,encode(extensions.digest(rows::text,'sha256'),'hex')
 from (select ((observed_at at time zone 'America/New_York')-interval '5 hours')::date d,game_id,count(*)::int cnt,jsonb_agg(to_jsonb(s) order by observed_at) rows from hoop_private.research_player_samples s where observed_at < ((date_trunc('day',(now() at time zone 'America/New_York')-interval '5 hours')+interval '5 hours') at time zone 'America/New_York') group by 1,2) x
 on conflict(slate_date,game_id,dataset) do nothing;
 get diagnostics p=row_count;
 return jsonb_build_object('game_batches',n,'player_batches',p);
end $$;
revoke execute on function hoop_private.research_export_stage() from public,anon,authenticated;
-- Disable unconditional deletion until external object-store verification is implemented.
select cron.unschedule(jobid) from cron.job where jobname='hoop_research_retention';
select cron.schedule('hoop_research_export_stage','30 12 * * *',$job$select hoop_private.research_export_stage();$job$);
