create table if not exists hoop_private.excitement_shadow_observations (
 game_id bigint not null check(game_id>0), observed_at timestamptz not null,
 elapsed numeric not null check(elapsed>=0), rating numeric not null check(rating between 0 and 100),
 home integer not null check(home>=0), away integer not null check(away>=0),
 period integer not null check(period between 1 and 8), paused boolean not null,
 primary key(game_id,observed_at)
);
alter table hoop_private.excitement_shadow_observations enable row level security;
revoke all on hoop_private.excitement_shadow_observations from public,anon,authenticated;
grant select,insert on hoop_private.excitement_shadow_observations to service_role;
create or replace function hoop_private.archive_excitement_observation() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.revision<=old.revision then return new; end if;
 insert into hoop_private.excitement_shadow_observations(game_id,observed_at,elapsed,rating,home,away,period,paused)
 select (s->>'game_id')::bigint,to_timestamp((s->>'at')::double precision),(s->>'elapsed')::numeric,(s->>'rating')::numeric,(s->>'home')::integer,(s->>'away')::integer,(s->>'period')::integer,(s->>'paused')::boolean
 from jsonb_each(new.history) e cross join lateral (select e.value->(jsonb_array_length(e.value)-1) s) x
 where jsonb_typeof(s)='object' and s->>'game_id'=e.key
 and abs((s->>'at')::double precision-extract(epoch from new.observed_at))<0.001
 on conflict do nothing;
 return new;
end $$;
revoke all on function hoop_private.archive_excitement_observation() from public,anon,authenticated;
grant execute on function hoop_private.archive_excitement_observation() to service_role;
create trigger archive_excitement_observation after update of revision on hoop_private.excitement_shadow_state for each row execute function hoop_private.archive_excitement_observation();
