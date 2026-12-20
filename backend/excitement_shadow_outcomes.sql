create table hoop_private.excitement_shadow_outcomes (
 game_id bigint not null, observed_at timestamptz not null, model text not null,
 signal text not null, status text not null check(status in ('hit','miss','censored')),
 lead_seconds numeric, resolved_at timestamptz not null default now(),
 primary key(game_id,observed_at,model,signal),
 foreign key(game_id,observed_at,model) references hoop_private.excitement_shadow_predictions(game_id,observed_at,model),
 check((status='hit' and lead_seconds>0) or (status<>'hit' and lead_seconds is null))
);
alter table hoop_private.excitement_shadow_outcomes enable row level security;
revoke all on hoop_private.excitement_shadow_outcomes from public,anon,authenticated;
grant select,insert on hoop_private.excitement_shadow_outcomes to service_role;
create or replace function hoop_private.reconcile_excitement_shadow() returns integer language plpgsql security invoker set search_path='' as $$
declare p record; o record; anchor record; prev_at timestamptz; prev_elapsed numeric; prev_home integer; prev_away integer; target numeric; result text; lead numeric; n integer:=0;
begin
 for p in select q.game_id,q.observed_at,q.model,s.value as signal_data,s.value->>'signal' as signal from hoop_private.excitement_shadow_predictions q cross join lateral jsonb_array_elements(q.prediction->'signals') s where not exists(select 1 from hoop_private.excitement_shadow_outcomes x where (x.game_id,x.observed_at,x.model,x.signal)=(q.game_id,q.observed_at,q.model,s.value->>'signal')) order by q.observed_at limit 500 loop
 result:=null;lead:=null;
 select * into anchor from hoop_private.excitement_shadow_observations a where a.game_id=p.game_id and a.observed_at=p.observed_at;
 if not found then
 if p.observed_at<now()-interval '15 minutes' then result:='censored';end if;
 else
 target:=(p.signal_data->>'elapsed')::numeric+(p.signal_data->>'horizon_seconds')::numeric;
 prev_at:=anchor.observed_at;prev_elapsed:=anchor.elapsed;prev_home:=anchor.home;prev_away:=anchor.away;
 for o in select * from hoop_private.excitement_shadow_observations a where a.game_id=p.game_id and a.observed_at>p.observed_at order by a.observed_at limit 150 loop
 if o.observed_at-prev_at>interval '45 seconds' or o.period<>anchor.period or o.paused or o.elapsed<prev_elapsed or o.home<prev_home or o.away<prev_away then result:='censored';exit;end if;
 if o.elapsed>target then result:='miss';exit;end if;
 if o.elapsed>anchor.elapsed and ((p.signal='rising_excitement' and o.rating>=80) or (p.signal='clutch_finish_watch' and o.period=4 and o.elapsed>=2580 and abs(o.home-o.away)<=5) or (p.signal='comeback_watch' and case p.signal_data->>'trailing_team' when 'home' then o.away-o.home<=5 when 'away' then o.home-o.away<=5 else false end)) then result:='hit';lead:=o.elapsed-anchor.elapsed;exit;end if;
 if o.elapsed=target then result:='miss';exit;end if;
 prev_at:=o.observed_at;prev_elapsed:=o.elapsed;prev_home:=o.home;prev_away:=o.away;
 end loop;
 if result is null and prev_at<now()-interval '2 minutes' then result:='censored';end if;
 end if;
 if result is not null then
 insert into hoop_private.excitement_shadow_outcomes(game_id,observed_at,model,signal,status,lead_seconds) values(p.game_id,p.observed_at,p.model,p.signal,result,lead) on conflict do nothing;
 if found then n:=n+1;end if;
 end if;
 end loop;
 return n;
end $$;
revoke all on function hoop_private.reconcile_excitement_shadow() from public,anon,authenticated;
grant execute on function hoop_private.reconcile_excitement_shadow() to service_role;
