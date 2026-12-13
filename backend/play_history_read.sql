create function public.hoop_play_history_read() returns jsonb
language sql security invoker set search_path='' as $$
 select case when a.enabled and a.expires_at>clock_timestamp() and b.admission_profile='goat' and c.enabled then a.history else '{}'::jsonb end
 from public.hoop_play_collector a cross join public.hoop_api_budget b cross join public.hoop_collector c
 where a.id=1 and b.id=1 and c.id=1;
$$;
revoke all on function public.hoop_play_history_read() from public,anon,authenticated;
grant execute on function public.hoop_play_history_read() to service_role;
