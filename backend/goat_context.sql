-- Requires admission_profiles.sql. Profile is read from private database state, not HTTP inputs.
create or replace function public.hoop_context(p_token uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('history',c.momentum_history,'enabled',c.momentum_enabled,'profile',b.admission_profile)
 from public.hoop_collector c cross join public.hoop_api_budget b
 where c.id=1 and b.id=1 and c.token=p_token and c.enabled and c.lease_until>clock_timestamp();
$$;
revoke all on function public.hoop_context(uuid) from public,anon,authenticated;
grant execute on function public.hoop_context(uuid) to service_role;
