-- Isolated shadow ledger. No public model, scheduler, or provider changes.
create table hoop_private.predictive_shadow_alerts (
 policy text not null check(policy in ('baseline','persistent')),
 model_version text not null default 'shadow-50-v1' check(model_version='shadow-50-v1'),
 game_id bigint not null check(game_id>0),
 player_id bigint not null check(player_id>0),
 target integer not null check(target=50),
 first_observed_at timestamptz not null,
 recorded_at timestamptz not null default clock_timestamp(),
 period integer not null check(period between 1 and 20),
 game_clock text not null check(length(game_clock) between 1 and 40),
 points integer not null check(points between 0 and 49),
 tier text not null check(tier in ('50-point game watch','50-point game imminent','50-point game high-confidence pursuit')),
 primary key(model_version,policy,game_id,player_id,target)
);
create table hoop_private.predictive_shadow_outcomes (
 game_id bigint not null check(game_id>0),
 player_id bigint not null check(player_id>0),
 final_points integer not null check(final_points>=0),
 verified_at timestamptz not null,
 source text not null check(length(source) between 1 and 150),
 primary key(game_id,player_id)
);
alter table hoop_private.predictive_shadow_alerts enable row level security;
alter table hoop_private.predictive_shadow_outcomes enable row level security;
revoke all on hoop_private.predictive_shadow_alerts,hoop_private.predictive_shadow_outcomes from public,anon,authenticated;
grant select,insert on hoop_private.predictive_shadow_alerts,hoop_private.predictive_shadow_outcomes to service_role;
create function public.hoop_predictive_shadow_ingest(p_alerts jsonb) returns integer
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if p_alerts is null or jsonb_typeof(p_alerts)<>'array' then raise exception 'invalid alerts';end if;
 if jsonb_array_length(p_alerts)>100 then raise exception 'batch too large';end if;
 if exists(select 1 from jsonb_to_recordset(p_alerts) as a(policy text,game_id bigint,player_id bigint,target integer,observed_at double precision,period integer,clock text,points integer,tier text) where a.observed_at is null or a.observed_at not between extract(epoch from clock_timestamp())-120 and extract(epoch from clock_timestamp())+2) then raise exception 'invalid observation timestamp';end if;
 insert into hoop_private.predictive_shadow_alerts(policy,game_id,player_id,target,first_observed_at,period,game_clock,points,tier)
 select a.policy,a.game_id,a.player_id,a.target,to_timestamp(a.observed_at),a.period,a.clock,a.points,a.tier
 from jsonb_to_recordset(p_alerts) as a(policy text,game_id bigint,player_id bigint,target integer,observed_at double precision,period integer,clock text,points integer,tier text)
 order by a.observed_at
 on conflict do nothing;
 get diagnostics n=row_count;
 return n;
end;
$$;
revoke all on function public.hoop_predictive_shadow_ingest(jsonb) from public,anon,authenticated;
grant execute on function public.hoop_predictive_shadow_ingest(jsonb) to service_role;
create function hoop_private.predictive_shadow_report() returns table(policy text,alerts bigint,resolved bigint,true_alerts bigint,false_alerts bigint,unresolved bigint,alert_precision numeric)
language sql stable security invoker set search_path='' as $$
 select a.policy,count(*),count(o.player_id),count(*) filter(where o.final_points>=a.target),count(*) filter(where o.final_points<a.target),count(*) filter(where o.player_id is null),round(count(*) filter(where o.final_points>=a.target)::numeric/nullif(count(o.player_id),0),4)
 from hoop_private.predictive_shadow_alerts a left join hoop_private.predictive_shadow_outcomes o on o.game_id=a.game_id and o.player_id=a.player_id and o.verified_at>=a.first_observed_at
 group by a.policy order by a.policy;
$$;
revoke all on function hoop_private.predictive_shadow_report() from public,anon,authenticated;
grant execute on function hoop_private.predictive_shadow_report() to service_role;
