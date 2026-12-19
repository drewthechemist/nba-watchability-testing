create table if not exists hoop_private.player_season_context(as_of date primary key,through date not null,players jsonb not null,created_at timestamptz not null default now(),check(through<as_of),check(jsonb_typeof(players)='object'));
alter table hoop_private.player_season_context enable row level security;
revoke all on hoop_private.player_season_context from public,anon,authenticated;
grant select,insert,update on hoop_private.player_season_context to service_role;
create or replace function public.hoop_ingest_player_season_context(p jsonb) returns integer language plpgsql security invoker set search_path='' as $$
declare d date; t date; n integer;
begin
 d:=(p->>'as_of')::date;t:=(p->>'through')::date;
 if d is null or t is null or d<>(now() at time zone 'America/New_York')::date or t>=d or t<d-3 or p->>'scope' is distinct from 'regular-season-to-date' or jsonb_typeof(p->'players') is distinct from 'object' then raise exception 'invalid season context';end if;
 select count(*) into n from jsonb_each(p->'players');
 if n<100 or n>1000 or exists(select 1 from jsonb_each(p->'players') x where x.key !~ '^[1-9][0-9]{0,15}$' or coalesce((x.value->>'games')::int,0) not between 1 and 82 or exists(select 1 from unnest(array['pts','reb','ast','stl','blk']) k where jsonb_typeof(x.value->'average'->k) is distinct from 'number' or jsonb_typeof(x.value->'high'->k) is distinct from 'number' or coalesce((x.value->'average'->>k)::numeric,-1) not between 0 and coalesce((x.value->'high'->>k)::numeric,-1) or coalesce((x.value->'high'->>k)::numeric,-1) not between 0 and 150 or mod((x.value->'high'->>k)::numeric,1)<>0)) then raise exception 'invalid profiles';end if;
 insert into hoop_private.player_season_context(as_of,through,players) values(d,t,p->'players') on conflict(as_of) do update set through=excluded.through,players=excluded.players,created_at=now() where hoop_private.player_season_context.through<=excluded.through;
 return n;
end $$;
revoke all on function public.hoop_ingest_player_season_context(jsonb) from public,anon,authenticated;
grant execute on function public.hoop_ingest_player_season_context(jsonb) to service_role;
create or replace function public.hoop_get_player_season_context(p_date date) returns jsonb language sql stable security invoker set search_path='' as $$select jsonb_build_object('as_of',as_of,'through',through,'players',players) from hoop_private.player_season_context where as_of=p_date;$$;
revoke all on function public.hoop_get_player_season_context(date) from public,anon,authenticated;
grant execute on function public.hoop_get_player_season_context(date) to service_role;
create table if not exists hoop_private.player_season_descriptor_samples(game_id bigint,player_id bigint,observed_at timestamptz,period integer,clock text,descriptors jsonb not null,primary key(game_id,player_id,observed_at),check(jsonb_typeof(descriptors)='array' and jsonb_array_length(descriptors) between 1 and 2));
alter table hoop_private.player_season_descriptor_samples enable row level security;
revoke all on hoop_private.player_season_descriptor_samples from public,anon,authenticated;
grant select,insert on hoop_private.player_season_descriptor_samples to service_role;
create or replace function public.hoop_record_player_season_descriptors(p jsonb) returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p)>600 then raise exception 'invalid descriptor batch';end if;
 insert into hoop_private.player_season_descriptor_samples select game_id,player_id,to_timestamp(observed_at),period,clock,descriptors from jsonb_to_recordset(p) as x(game_id bigint,player_id bigint,observed_at double precision,period int,clock text,descriptors jsonb) where game_id>0 and player_id>0 and observed_at between extract(epoch from now())-60 and extract(epoch from now()) and period between 1 and 8 and length(clock)<=32 and jsonb_typeof(descriptors)='array' and jsonb_array_length(descriptors) between 1 and 2 and length(descriptors::text)<500 on conflict do nothing;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.hoop_record_player_season_descriptors(jsonb) from public,anon,authenticated;
grant execute on function public.hoop_record_player_season_descriptors(jsonb) to service_role;
