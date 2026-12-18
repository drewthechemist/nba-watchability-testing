create table hoop_private.predictive_observation_coverage (
 game_id bigint primary key check(game_id>0),
 first_seen timestamptz not null,
 last_seen timestamptz not null,
 samples bigint not null check(samples>0),
 check(last_seen>=first_seen)
);
alter table hoop_private.predictive_observation_coverage enable row level security;
revoke all on hoop_private.predictive_observation_coverage from public,anon,authenticated;
grant select,insert,update on hoop_private.predictive_observation_coverage to service_role;
create function hoop_private.record_predictive_coverage() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.revision<=old.revision then return new; end if;
 insert into hoop_private.predictive_observation_coverage(game_id,first_seen,last_seen,samples)
 select k::bigint,to_timestamp((s->>'observed_at')::double precision),to_timestamp((s->>'observed_at')::double precision),1
 from jsonb_each(new.history) e(k,v)
 cross join lateral (select e.v->(jsonb_array_length(e.v)-1) s) x
 where k ~ '^[0-9]{1,15}$' and jsonb_typeof(s)='object'
 and (s->>'game_id')=k
 and (s->>'observed_at')::double precision between extract(epoch from clock_timestamp())-30 and extract(epoch from clock_timestamp())+2
 on conflict(game_id) do update set last_seen=excluded.last_seen,samples=hoop_private.predictive_observation_coverage.samples+1
 where excluded.last_seen>hoop_private.predictive_observation_coverage.last_seen;
 return new;
end;$$;
revoke all on function hoop_private.record_predictive_coverage() from public,anon,authenticated;
grant execute on function hoop_private.record_predictive_coverage() to service_role;
create trigger record_predictive_coverage after update of revision on hoop_private.predictive_shadow_state for each row execute function hoop_private.record_predictive_coverage();
