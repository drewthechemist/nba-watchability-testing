-- Inert startup planner. No cron, profile mutation, dispatch, or collector activation.
create table hoop_private.startup_control(
 id integer primary key check(id=1),enabled boolean not null default false,
 goat_verified boolean not null default false,last_started date,
 managed_active boolean not null default false
);
insert into hoop_private.startup_control(id) values(1);
alter table hoop_private.startup_control enable row level security;
revoke all on hoop_private.startup_control from public,anon,authenticated,service_role;
create function hoop_private.startup_preview()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t timestamptz:=clock_timestamp(); d date; cfg hoop_private.startup_control%rowtype;
 p hoop_private.daily_plan%rowtype; b public.hoop_api_budget%rowtype;
 reason text; available integer; deadline timestamptz;
begin
 select * into cfg from hoop_private.startup_control where id=1;
 d:=(t at time zone 'America/New_York')::date;
 select * into p from hoop_private.daily_plan where service_date=d;
 select * into b from public.hoop_api_budget where id=1;
 available:=greatest(0,b.max_requests-case when b.day_utc=(t at time zone 'UTC')::date then b.requests else 0 end);
 reason:=case
 when cfg.enabled is distinct from true then 'disabled'
 when b.admission_profile is null then 'budget unavailable'
 when b.admission_profile='goat' and not cfg.goat_verified then 'entitlement unverified'
 when cfg.last_started=d then 'already started'
 when exists(select 1 from hoop_private.scheduler where enabled)
 or exists(select 1 from hoop_private.player_scheduler where enabled)
 or exists(select 1 from hoop_private.play_scheduler where enabled)
 or exists(select 1 from public.hoop_collector where enabled or lease_until>t)
 or exists(select 1 from public.hoop_player_collector where enabled or lease_until>t)
 or exists(select 1 from public.hoop_play_collector where enabled or lease_until>t)
 or exists(select 1 from public.hoop_observation_control where enabled and expires_at>t and remaining>0)
 then 'busy'
 else hoop_private.planned_window(t,d,p.observed_at,p.first_tip,p.last_tip) end;
 if reason='eligible' and available<65 then reason:='insufficient budget';end if;
 if p.last_tip is not null then deadline:=least(p.last_tip+interval '4 hours',((d+1)+time '04:00') at time zone 'America/New_York');end if;
 return jsonb_build_object('status',reason,'service_date',d,'profile',b.admission_profile,'available',available,
 'deadline',deadline,'score_interval',case when b.admission_profile='goat' then 5 else 15 end,
 'score_cap',least(available,case when b.admission_profile='goat' then 15000 else 1500 end),
 'player_cap',case when b.admission_profile='goat' and cfg.goat_verified then least(10000,greatest(0,available-1000)/3) else 0 end,
 'play_cap',case when b.admission_profile='goat' and cfg.goat_verified then least(15000,greatest(0,available-1000)/3) else 0 end);
end;
$$;
revoke all on function hoop_private.startup_preview() from public,anon,authenticated,service_role;
