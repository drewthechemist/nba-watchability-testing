create or replace function hooptensity_predictive_private.compatible_probability(p integer,t double precision,m integer)
returns double precision language plpgsql immutable strict set search_path='' as $$
declare f double precision[]; z double precision; l double precision:=-9.535848153943787; c double precision:=1.1449682600913835; mu double precision; term double precision; total double precision; i integer;
means double precision[]:=array[.4007686581976491,.4579626149137127,.5779810936880077,.5627125169035042,5.818397063394333,.4528135533372299];
scales double precision[]:=array[.10101631235993994,.3171037897414305,.4360978017775502,.1706614748892771,7.030972565363272,.37648283686223155];
lc double precision[]:=array[1.5780060169891965,1.4237397281843858,-.7775590372979551,.44932835853067615,-1.0255579564195343,-.513950807536729];
cc double precision[]:=array[.1536829414853604,.4411495063457365,.24241344755570154,-.07186578578244547,-.46329748813399796,-.6637533978185213];
begin
if p<15 or p>=50 or t<12 or t>=48 or m<0 or m>1000 then return null; end if;
f:=array[p/50.0::float8,(48-t)/24,least(m,40)/20.0::float8,p/t,(50-p)/greatest(48-t,1),m*t/960];
for i in 1..6 loop z:=(f[i]-means[i])/scales[i]; l:=l+z*lc[i]; c:=c+z*cc[i]; end loop;
mu:=exp(c); term:=exp(-mu); total:=term;
for i in 1..49-p loop term:=term*mu/i; total:=total+term; end loop;
return (1/(1+exp(-l))+greatest(0,least(1,1-total)))/2;
end; $$;
revoke all on function hooptensity_predictive_private.compatible_probability(integer,double precision,integer) from public,anon,authenticated;
create or replace function hooptensity_predictive_private.compatible_tick()
returns jsonb language plpgsql set search_path='' set statement_timeout='5s' as $$
declare n timestamptz:=clock_timestamp(); ver text:='live-compatible-2026-12-16-v1'; r record; s jsonb; p jsonb; t double precision; g bigint; pid bigint; pts integer; margin integer; stamp timestamptz; prev record; prior boolean; done_minute boolean; tier_value text; captured integer:=0; alerts integer:=0; rawclock text; parts text[]; period integer;
begin
if not pg_try_advisory_xact_lock(721504,1) then return jsonb_build_object('status','busy'); end if;
for r in select f.payload,pc.history from public.hoop_feed f cross join public.hoop_player_collector pc where f.kind='live' and pc.id=1 and pc.enabled and f.observed_at between n-interval '30 seconds' and n and pc.observed_at between n-interval '30 seconds' and n loop
for s in select value from jsonb_array_elements(r.payload->'rankings') loop
if coalesce(s->>'game_id','') !~ '^[0-9]{1,15}$' or coalesce(s->>'period','') !~ '^[1-4]$' or coalesce(s->>'home_score','') !~ '^[0-9]{1,3}$' or coalesce(s->>'away_score','') !~ '^[0-9]{1,3}$' then continue; end if;
g:=(s->>'game_id')::bigint; period:=(s->>'period')::int;
rawclock:=regexp_replace(trim(s->>'clock'),'^Q[1-4] +','','i');
parts:=regexp_match(rawclock,'^([0-9]{1,2}):([0-9]{2}(\.[0-9]+)?)$');
if parts is null then parts:=regexp_match(rawclock,'^PT(?:([0-9]+)M)?([0-9]+(\.[0-9]+)?)S$'); end if;
if parts is null or parts[2]::float8>=60 then continue; end if;
t:=period*12-coalesce(parts[1]::float8,0)-parts[2]::float8/60;
if t<(period-1)*12 or t>period*12 then continue; end if;
margin:=abs((s->>'home_score')::int-(s->>'away_score')::int);
s:=jsonb_build_object('row',s,'current',r.history->g::text->'current');
if s->'current' is null or jsonb_typeof(s->'current') is distinct from 'object' or s->'current'->>'game_id' is distinct from g::text or s->'current'->>'period' is distinct from period::text or s->'current'->>'home_score' is distinct from s->'row'->>'home_score' or s->'current'->>'away_score' is distinct from s->'row'->>'away_score' then continue; end if;
if coalesce(s->'current'->>'observed_at','') !~ '^[0-9]{1,12}(\.[0-9]+)?$' then continue; end if;
stamp:=to_timestamp((s->'current'->>'observed_at')::float8);
if stamp not between n-interval '30 seconds' and n or jsonb_typeof(s->'current'->'players') is distinct from 'array' then continue; end if;
if jsonb_array_length(s->'current'->'players')>100 or jsonb_array_length(s->'current'->'players')<>(select count(distinct value->>'player_id') from jsonb_array_elements(s->'current'->'players')) then continue; end if;
for p in select value from jsonb_array_elements(s->'current'->'players') loop
if coalesce(p->>'player_id','') !~ '^[0-9]{1,15}$' or coalesce(p->>'pts','') !~ '^[0-9]{1,3}$' then continue; end if;
pid:=(p->>'player_id')::bigint; pts:=(p->>'pts')::int;
if pid<=0 or g<=0 then continue; end if;
select o.observed_at,o.elapsed,o.points into prev from hooptensity_predictive_private.observations o where o.model_version=ver and o.game_id=g and o.player_id=pid order by o.observed_at desc limit 1;
if found and (stamp<=prev.observed_at or t<prev.elapsed or pts<prev.points) then continue; end if;
select exists(select 1 from hooptensity_predictive_private.observations o where o.model_version=ver and o.game_id=g and o.player_id=pid and o.elapsed between t-6 and t-3 and o.observed_at<stamp and o.points<=pts) into prior;
select exists(select 1 from hooptensity_predictive_private.observations o where o.model_version=ver and o.game_id=g and o.player_id=pid and floor(o.elapsed)=floor(t) and o.elapsed>=12 and o.points between 15 and 49 and exists(select 1 from hooptensity_predictive_private.observations q where q.model_version=ver and q.game_id=g and q.player_id=pid and q.observed_at<o.observed_at and q.elapsed between o.elapsed-6 and o.elapsed-3 and q.points<=o.points)) into done_minute;
tier_value:=null;
if prior and not done_minute and hooptensity_predictive_private.compatible_probability(pts,t,margin)>=(case when t<36 then .7 else .3 end) then tier_value:='watch'; end if;
insert into hooptensity_predictive_private.observations(model_version,game_id,player_id,observed_at,elapsed,points,tier) values(ver,g,pid,stamp,t,pts,tier_value) on conflict do nothing;
if found then captured:=captured+1; if tier_value is not null then alerts:=alerts+1; end if; end if;
end loop;
end loop;
end loop;
return jsonb_build_object('status','ok','captured',captured,'alerts',alerts);
end; $$;
revoke all on function hooptensity_predictive_private.compatible_tick() from public,anon,authenticated;