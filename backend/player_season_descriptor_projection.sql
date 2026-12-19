-- Release-gated read-only projection of short-lived factual descriptors.
create or replace function public.hoop_live_season_descriptors() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb)) from (
 select d.game_id,d.player_id,extract(epoch from d.observed_at)::double precision as observed_at,d.period,d.clock,d.descriptors
 from hoop_private.player_season_descriptor_samples d
 cross join public.hoop_feed f
 where f.kind='live' and f.observed_at between now()-interval '30 seconds' and now()
 and d.observed_at between now()-interval '30 seconds' and now()
 and exists(select 1 from jsonb_array_elements(f.payload->'player_leaderboard') p where p->>'game_id'=d.game_id::text and p->>'player_id'=d.player_id::text and p->>'period'=d.period::text and p->>'clock'=d.clock and case when jsonb_typeof(p->'observed_at')='number' then (p->>'observed_at')::numeric=extract(epoch from d.observed_at) else false end)
 and exists(select 1 from jsonb_array_elements(f.payload->'rankings') g where g->>'game_id'=d.game_id::text and g->>'period'=d.period::text and g->>'clock'=d.clock and g->'paused'='false'::jsonb)
 order by d.observed_at desc limit 50
 ) s;
$$;
revoke all on function public.hoop_live_season_descriptors() from public,anon,authenticated;
grant execute on function public.hoop_live_season_descriptors() to service_role;
