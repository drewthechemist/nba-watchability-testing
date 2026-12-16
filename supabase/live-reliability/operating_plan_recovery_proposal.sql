-- Review-only recovery proposal. No scheduler changes or provider requests.
-- A complete remaining slate is NOT proof of a complete daily slate.
-- Require trusted full-day schedule evidence from the original schedule producer.
-- Until that producer and gateway are updated, recovery deliberately returns unavailable.
create or replace function hoop_private.plan_recovery_candidate(p_now timestamptz,p_observed timestamptz,p_payload jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $fn$
declare d date; first_tip timestamptz; last_tip timestamptz; n integer; distinct_ids integer; valid_count integer;
begin
 d:=(p_now at time zone 'America/New_York')::date;
 if p_now is null or p_observed is null or p_observed>p_now or p_observed<p_now-interval '18 hours'
 or (p_observed at time zone 'America/New_York')::date is distinct from d
 or p_payload->>'date' is distinct from d::text
 or p_payload->'complete_remaining_slate' is distinct from 'true'::jsonb
 or p_payload->'complete_daily_slate' is distinct from 'true'::jsonb
 or jsonb_typeof(p_payload->'expected_daily_games') is distinct from 'number'
 or jsonb_typeof(p_payload->'predictions') is distinct from 'array' then
 return jsonb_build_object('status','unavailable');end if;
 if jsonb_array_length(p_payload->'predictions') not between 1 and 15 then
 return jsonb_build_object('status','unavailable');end if;
 select count(*),count(distinct v->>'game_id'),count(*) filter(where jsonb_typeof(v->'game_id')='number' and v->>'game_id'~'^[1-9][0-9]*$' and jsonb_typeof(v->'tipoff')='string'),min((v->>'tipoff')::timestamptz),max((v->>'tipoff')::timestamptz)
 into n,distinct_ids,valid_count,first_tip,last_tip from jsonb_array_elements(p_payload->'predictions') v;
 if n<>distinct_ids or n<>valid_count or p_payload->>'expected_daily_games' is distinct from n::text or first_tip is null or first_tip<=p_observed
 or (first_tip at time zone 'America/New_York')::date is distinct from d
 or (last_tip at time zone 'America/New_York')::date is distinct from d
 or p_now>=least(last_tip+interval '4 hours',((d+1)+time '04:00') at time zone 'America/New_York') then
 return jsonb_build_object('status','unavailable');end if;
 return jsonb_build_object('status','eligible','service_date',d,'observed_at',p_observed,'first_tip',first_tip,'last_tip',last_tip,'game_count',n);
 exception when invalid_datetime_format or datetime_field_overflow or invalid_parameter_value then
 return jsonb_build_object('status','unavailable');
end $fn$;
revoke all on function hoop_private.plan_recovery_candidate(timestamptz,timestamptz,jsonb) from public,anon,authenticated,service_role;

create or replace function hoop_private.recover_missing_operating_plan()
returns text language plpgsql security invoker set search_path='' as $fn$
declare t timestamptz:=clock_timestamp();d date;cfg hoop_private.startup_control%rowtype; candidate jsonb; n integer;
begin
 d:=(t at time zone 'America/New_York')::date;
 select * into cfg from hoop_private.startup_control where id=1 for update;
 if not found or cfg.enabled is distinct from true then return 'disabled';end if;
 if cfg.managed_active or cfg.last_started=d then return 'session protected';end if;
 if exists(select 1 from hoop_private.daily_plan where service_date=d) then return 'plan exists';end if;
 select hoop_private.plan_recovery_candidate(t,observed_at,payload) into candidate from public.hoop_feed where kind='pregame';
 if candidate->>'status' is distinct from 'eligible' then return 'plan unavailable';end if;
 -- Never overwrite a concurrently published authoritative plan.
 insert into hoop_private.daily_plan(service_date,observed_at,first_tip,last_tip,game_count)
 values(d,(candidate->>'observed_at')::timestamptz,(candidate->>'first_tip')::timestamptz,(candidate->>'last_tip')::timestamptz,(candidate->>'game_count')::integer)
 on conflict(service_date) do nothing;
 get diagnostics n=row_count;
 return case when n=1 then 'recovered' else 'plan exists' end;
end $fn$;
revoke all on function hoop_private.recover_missing_operating_plan() from public,anon,authenticated,service_role;
