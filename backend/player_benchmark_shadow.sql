create table if not exists hoop_private.player_benchmark_snapshots(as_of date primary key,through date not null,players jsonb not null,created_at timestamptz not null default now(),check(through<as_of),check(jsonb_typeof(players)='object'));
alter table hoop_private.player_benchmark_snapshots enable row level security;
revoke all on hoop_private.player_benchmark_snapshots from public,anon,authenticated;
grant select,insert,update on hoop_private.player_benchmark_snapshots to service_role;
create or replace function public.hoop_ingest_player_benchmarks(p jsonb) returns integer language plpgsql security invoker set search_path='' as $$
declare d date; t date; n integer;
begin
 d:=(p->>'as_of')::date;t:=(p->>'through')::date;
 if d is null or t is null or d<>(now() at time zone 'America/New_York')::date or t>=d or t<d-3 or jsonb_typeof(p->'players') is distinct from 'object' then raise exception 'invalid benchmark snapshot';end if;
 select count(*) into n from jsonb_each(p->'players');
 if n<100 or n>1000 or exists(select 1 from jsonb_each(p->'players') x where x.key !~ '^[1-9][0-9]{0,15}$' or jsonb_typeof(x.value) is distinct from 'object' or coalesce((x.value->>'games')::int,0) not between 10 and 30 or coalesce((x.value->>'mean')::numeric,-1) not between 0 and 300 or coalesce((x.value->>'sd')::numeric,-1) not between 0 and 300 or coalesce((x.value->>'minutes')::numeric,0) not between 0.001 and 70) then raise exception 'invalid benchmark rows';end if;
 insert into hoop_private.player_benchmark_snapshots(as_of,through,players) values(d,t,p->'players') on conflict(as_of) do update set through=excluded.through,players=excluded.players,created_at=now() where hoop_private.player_benchmark_snapshots.through<=excluded.through;
 return n;
end $$;
revoke all on function public.hoop_ingest_player_benchmarks(jsonb) from public,anon,authenticated;
grant execute on function public.hoop_ingest_player_benchmarks(jsonb) to service_role;
create table if not exists hoop_private.player_benchmark_shadow_samples(game_id bigint,player_id bigint,observed_at timestamptz,period integer,clock text,baseline numeric,strict numeric,centered numeric,benchmark_games integer,deviation numeric,primary key(game_id,player_id,observed_at));
alter table hoop_private.player_benchmark_shadow_samples enable row level security;
revoke all on hoop_private.player_benchmark_shadow_samples from public,anon,authenticated;
grant select,insert on hoop_private.player_benchmark_shadow_samples to service_role;
create or replace function public.hoop_player_benchmark_shadow_input() returns jsonb language sql stable security invoker set search_path='' as $$
select jsonb_build_object('now',extract(epoch from now()),'slate_date',((now() at time zone 'America/New_York')-interval '5 hours')::date,'snapshot',(select jsonb_build_object('as_of',as_of,'through',through,'players',players) from hoop_private.player_benchmark_snapshots where as_of=((now() at time zone 'America/New_York')-interval '5 hours')::date),'rows',coalesce((select payload->'rankings' from public.hoop_feed where kind='live' and observed_at between now()-interval '30 seconds' and now()),'[]'::jsonb),'history',coalesce((select history from public.hoop_player_collector where id=1 and observed_at between now()-interval '30 seconds' and now()),'{}'::jsonb));$$;
revoke all on function public.hoop_player_benchmark_shadow_input() from public,anon,authenticated;
grant execute on function public.hoop_player_benchmark_shadow_input() to service_role;
create or replace function public.hoop_record_player_benchmark_shadow(p jsonb) returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p)>600 then raise exception 'invalid shadow batch';end if;
 insert into hoop_private.player_benchmark_shadow_samples select game_id,player_id,to_timestamp(observed_at),period,clock,baseline,strict,centered,benchmark_games,deviation from jsonb_to_recordset(p) as x(game_id bigint,player_id bigint,observed_at double precision,period int,clock text,baseline numeric,strict numeric,centered numeric,benchmark_games int,deviation numeric) where observed_at between extract(epoch from now())-60 and extract(epoch from now()) and baseline between 0 and 100 and strict between 0 and 100 and centered between 0 and 100 and abs(strict-baseline)<=6.1 and abs(centered-baseline)<=8.1 and benchmark_games between 10 and 30 on conflict do nothing;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.hoop_record_player_benchmark_shadow(jsonb) from public,anon,authenticated;
grant execute on function public.hoop_record_player_benchmark_shadow(jsonb) to service_role;
