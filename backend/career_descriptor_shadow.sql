create table if not exists hoop_private.career_descriptor_observations (
game_id bigint not null, player_id bigint not null, observed_at timestamptz not null, period integer not null check(period between 1 and 8), clock text not null check(length(clock)<=32), descriptors jsonb not null check(jsonb_typeof(descriptors)='array' and jsonb_array_length(descriptors) between 1 and 2 and octet_length(descriptors::text)<500), primary key(game_id,player_id,observed_at));
alter table hoop_private.career_descriptor_observations enable row level security;
revoke all on hoop_private.career_descriptor_observations from public,anon,authenticated;
grant select,insert on hoop_private.career_descriptor_observations to service_role;
create index if not exists career_descriptor_observations_time on hoop_private.career_descriptor_observations(observed_at);
create table if not exists hoop_private.career_context_certified (
as_of date primary key, through date not null check(through=as_of-1), players jsonb not null check(jsonb_typeof(players)='object' and octet_length(players::text)<1000000), created_at timestamptz default now());
alter table hoop_private.career_context_certified enable row level security;
revoke all on hoop_private.career_context_certified from public,anon,authenticated;
grant select on hoop_private.career_context_certified to service_role;
create or replace function public.hoop_get_certified_career_context(p_date date) returns jsonb language sql stable security invoker set search_path='' as $$
select jsonb_build_object('as_of',as_of,'through',through,'players',players) from hoop_private.career_context_certified where as_of=p_date and through=p_date-1;
$$;
revoke all on function public.hoop_get_certified_career_context(date) from public,anon,authenticated;
grant execute on function public.hoop_get_certified_career_context(date) to service_role;
create or replace function public.hoop_record_career_descriptor_observations(p jsonb) returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p)>600 then raise exception 'invalid observation batch'; end if;
insert into hoop_private.career_descriptor_observations(game_id,player_id,observed_at,period,clock,descriptors)
select x.game_id,x.player_id,to_timestamp(x.observed_at),x.period,x.clock,x.descriptors from jsonb_to_recordset(p) as x(game_id bigint,player_id bigint,observed_at double precision,period integer,clock text,descriptors jsonb)
where x.game_id>0 and x.player_id>0 and to_timestamp(x.observed_at) between now()-interval '60 seconds' and now()
and exists(select 1 from hoop_private.career_context_certified c where c.as_of=((now() at time zone 'America/New_York')-interval '5 hours')::date and c.players->x.player_id::text->'career_complete'='true'::jsonb and c.players->x.player_id::text->'identity_verified'='true'::jsonb and c.players->x.player_id::text->'historical_reconciled'='true'::jsonb and c.players->x.player_id::text->'debut_verified'='true'::jsonb and c.players->x.player_id::text->'current_season_reconciled'='true'::jsonb and c.players->x.player_id::text->'usage_approved'='true'::jsonb)
on conflict do nothing;
get diagnostics n=row_count;return n;
end;$$;
revoke all on function public.hoop_record_career_descriptor_observations(jsonb) from public,anon,authenticated;
grant execute on function public.hoop_record_career_descriptor_observations(jsonb) to service_role;