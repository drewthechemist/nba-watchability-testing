begin;
create table if not exists hooptensity_predictive_private.triple_double_observations (
 game_id bigint not null, player_id bigint not null, observed_at timestamptz not null,
 elapsed double precision not null, minutes_played double precision not null,
 points integer not null, rebounds integer not null, assists integer not null, margin integer not null,
 expected_minutes double precision not null, feasibility double precision not null, tier text not null,
 primary key(game_id,player_id,observed_at),
 check(tier in ('none','watch','strong'))
);
alter table hooptensity_predictive_private.triple_double_observations enable row level security;
revoke all on hooptensity_predictive_private.triple_double_observations from public,anon,authenticated;
create or replace function hooptensity_predictive_private.triple_double_tick()
returns jsonb language plpgsql set search_path to '' set statement_timeout to '5s' as $$
declare n timestamptz:=clock_timestamp(); r record; s jsonb; c jsonb; p jsonb; parts text[]; g bigint; period integer; t double precision; rem double precision; m double precision; margin integer; pts integer; reb integer; ast integer; opportunity double precision; em double precision; f double precision; tier text; stamp timestamptz; captured integer:=0;
begin
 if not pg_try_advisory_xact_lock(721504,2) then return jsonb_build_object('status','busy'); end if;
 for r in select feed.payload,pc.history from public.hoop_feed feed cross join public.hoop_player_collector pc where feed.kind='live' and pc.id=1 and pc.enabled and feed.observed_at between n-interval '30 seconds' and n and pc.observed_at between n-interval '30 seconds' and n loop
 for s in select value from jsonb_array_elements(r.payload->'rankings') loop
 if coalesce(s->>'game_id','') !~ '^[0-9]{1,15}$' or coalesce(s->>'period','') !~ '^[1-4]$' or coalesce(s->>'home_score','') !~ '^[0-9]{1,3}$' or coalesce(s->>'away_score','') !~ '^[0-9]{1,3}$' or s->>'paused'='true' then continue; end if;
 g:=(s->>'game_id')::bigint; period:=(s->>'period')::int;
 parts:=regexp_match(regexp_replace(trim(s->>'clock'),'^Q[1-4] +','','i'),'^([0-9]{0,2}):([0-9]{2}([.][0-9]+)?)$');
 if parts is null then parts:=regexp_match(trim(s->>'clock'),'^PT(?:([0-9]+)M)?([0-9]+([.][0-9]+)?)S$'); end if;
 if parts is null or parts[2]::float8>=60 then continue; end if;
 t:=period*12-coalesce(nullif(parts[1],'')::float8,0)-parts[2]::float8/60; rem:=48-t;
 if t<18 or t<(period-1)*12 or t>period*12 or rem<=0 then continue; end if;
 margin:=abs((s->>'home_score')::int-(s->>'away_score')::int);
 c:=r.history->g::text->'current';
 if jsonb_typeof(c) is distinct from 'object' or c->>'game_id' is distinct from g::text or c->>'period' is distinct from period::text or c->>'home_score' is distinct from s->>'home_score' or c->>'away_score' is distinct from s->>'away_score' or coalesce(c->>'observed_at','') !~ '^[0-9]{1,12}([.][0-9]+)?$' or jsonb_typeof(c->'players') is distinct from 'array' then continue; end if;
 stamp:=to_timestamp((c->>'observed_at')::float8);
 if stamp not between n-interval '30 seconds' and n or jsonb_array_length(c->'players')>100 or jsonb_array_length(c->'players')<>(select count(distinct value->>'player_id') from jsonb_array_elements(c->'players')) then continue; end if;
 for p in select value from jsonb_array_elements(c->'players') loop
 if coalesce(p->>'player_id','') !~ '^[0-9]{1,15}$' or coalesce(p->>'pts','') !~ '^[0-9]{1,3}$' or coalesce(p->>'reb','') !~ '^[0-9]{1,3}$' or coalesce(p->>'ast','') !~ '^[0-9]{1,3}$' or coalesce(p->>'minutes_played','') !~ '^[0-9]{1,2}([.][0-9]+)?$' then continue; end if;
 m:=(p->>'minutes_played')::float8; pts:=(p->>'pts')::int; reb:=(p->>'reb')::int; ast:=(p->>'ast')::int;
 if m<8 or m>t+.1 or (pts>=10 and reb>=10 and ast>=10) then continue; end if;
 opportunity:=case when margin>=25 then case when t>=36 then .2 else .5 end when margin>=18 then case when t>=36 then .4 else .7 end when margin>=12 then case when t>=36 then .75 else .9 end else 1 end;
 em:=least(rem,rem*least(.94,m/t)*opportunity);
 f:=least(case when pts>=10 then 'Infinity'::float8 else (pts+8*.45)/(m+8)*em/(10-pts) end,case when reb>=10 then 'Infinity'::float8 else (reb+8*.17)/(m+8)*em/(10-reb) end,case when ast>=10 then 'Infinity'::float8 else (ast+8*.13)/(m+8)*em/(10-ast) end);
 tier:=case when em>=1 and f>=1.15 then 'strong' when em>=2 and f>=.8 then 'watch' else 'none' end;
 insert into hooptensity_predictive_private.triple_double_observations values(g,(p->>'player_id')::bigint,stamp,t,m,pts,reb,ast,margin,em,f,tier) on conflict do nothing;
 if found then captured:=captured+1; end if;
 end loop;
 end loop;
 end loop;
 return jsonb_build_object('status','ok','captured',captured);
end; $$;
revoke all on function hooptensity_predictive_private.triple_double_tick() from public,anon,authenticated;
commit;