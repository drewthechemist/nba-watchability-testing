-- Staged migration, not yet applied. Only service_role can invoke.
-- Reuse the full publisher's transaction lock and retain the original capture
-- timestamp so injury refreshes cannot block a newer full scoring run.
create or replace function public.hoop_publish_injury_refresh(
 p_expected jsonb, p_updated jsonb
) returns text language plpgsql security invoker set search_path = '' as $$
declare current_payload jsonb; old_row jsonb; new_row jsonb; old_at timestamptz;
 new_at timestamptz; changes integer := 0; weights jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(483172,1);
 select payload into current_payload from public.hoop_feed where kind='pregame' for update;
 if current_payload is null or current_payload is distinct from p_expected then return 'conflict'; end if;
 if jsonb_typeof(p_updated->'predictions') is distinct from 'array'
 or (p_updated-'predictions') is distinct from (p_expected-'predictions')
 or p_expected->>'model' is distinct from 'v0.4'
 or p_expected->>'date' is distinct from ((clock_timestamp() at time zone 'America/New_York')::date)::text
 or (p_expected->>'captured_at')::timestamptz < clock_timestamp()-interval '24 hours'
 or p_expected->'complete_remaining_slate' is distinct from 'true'::jsonb
 or jsonb_array_length(p_updated->'predictions') <> jsonb_array_length(p_expected->'predictions')
 then raise exception 'invalid injury refresh envelope'; end if;
 for old_row in select value from jsonb_array_elements(p_expected->'predictions') loop
  select value into new_row from jsonb_array_elements(p_updated->'predictions') where value->'game_id'=old_row->'game_id';
  if not found then raise exception 'missing game'; end if;
  if new_row is not distinct from old_row then continue; end if;
  if (new_row-array['score','components','star_attribution','injury_notes','injury_observed_at']) is distinct from
     (old_row-array['score','components','star_attribution','injury_notes','injury_observed_at'])
  or (new_row->'components'-'star_availability') is distinct from (old_row->'components'-'star_availability')
  then raise exception 'immutable game inputs changed'; end if;
  old_at:=(old_row->>'injury_observed_at')::timestamptz;
  new_at:=(new_row->>'injury_observed_at')::timestamptz;
  if new_at is null or old_at is null or new_at<=old_at or new_at>clock_timestamp()+interval '5 seconds'
  or new_at>= (old_row->>'tipoff')::timestamptz
  or (old_row->>'tipoff')::timestamptz<=clock_timestamp()
  then raise exception 'invalid injury observation'; end if;
  changes:=changes+1;
 end loop;
 if changes=0 then return 'unchanged'; end if;
 update public.hoop_feed set payload=p_updated where kind='pregame';
 return 'published';
end $$;
revoke all on function public.hoop_publish_injury_refresh(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.hoop_publish_injury_refresh(jsonb,jsonb) to service_role;
