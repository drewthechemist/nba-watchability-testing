-- Review-only; deploy before the optional paused-game collector.
-- Existing lease checks and momentum/profile fields remain unchanged.
create or replace function public.hoop_context(p_token uuid)
returns jsonb language sql security invoker set search_path='' as $fn$
 select jsonb_build_object('history',c.momentum_history,'enabled',c.momentum_enabled,'profile',b.admission_profile,
 'previous_live',coalesce((select f.payload from public.hoop_feed f where f.kind='live' and f.observed_at<=clock_timestamp() and f.observed_at>=clock_timestamp()-interval '30 minutes'),'{}'::jsonb))
 from public.hoop_collector c cross join public.hoop_api_budget b
 where c.id=1 and b.id=1 and c.token=p_token and c.enabled and c.lease_until>clock_timestamp();
$fn$;
revoke all on function public.hoop_context(uuid) from public,anon,authenticated;
grant execute on function public.hoop_context(uuid) to service_role;
