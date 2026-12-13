-- Derived signals only; no raw provider response retained.
alter table public.hoop_play_collector add column history jsonb not null default '{}' check(jsonb_typeof(history)='object' and octet_length(history::text)<65536);
create function public.hoop_play_context(p_token uuid) returns jsonb
language sql security invoker set search_path='' as $$
 select jsonb_build_object('rankings',f.payload->'rankings','history',a.history,'remaining',greatest(0,b.max_requests-case when b.day_utc=(now() at time zone 'UTC')::date then b.requests else 0 end),
 'allowance',least(a.remaining,public.hoop_play_allowance(greatest(0,b.max_requests-case when b.day_utc=(now() at time zone 'UTC')::date then b.requests else 0 end),ceil(extract(epoch from ((date_trunc('day',clock_timestamp() at time zone 'UTC')+interval '1 day') at time zone 'UTC')-clock_timestamp()))::integer)))
 from public.hoop_play_collector a cross join public.hoop_api_budget b cross join public.hoop_collector c cross join public.hoop_feed f
 where a.id=1 and b.id=1 and c.id=1 and f.kind='live' and c.enabled and a.enabled and a.token=p_token and a.lease_until>clock_timestamp() and a.expires_at>clock_timestamp() and b.admission_profile='goat' and f.observed_at between clock_timestamp()-interval '30 seconds' and clock_timestamp();
$$;
create function public.hoop_play_finish(p_token uuid,p_history jsonb,p_ok boolean) returns boolean
language sql security invoker set search_path='' as $$
 with released as (
 update public.hoop_play_collector set token=null,lease_until='-infinity',next_poll=clock_timestamp()+make_interval(secs=>case when p_ok then 5 else 60 end),history=case when p_ok then p_history else '{}'::jsonb end
 where id=1 and enabled and token=p_token and lease_until>clock_timestamp() and expires_at>clock_timestamp()
 and exists(select 1 from public.hoop_api_budget where id=1 and admission_profile='goat')
 returning id
 ) select exists(select 1 from released);
$$;
revoke all on function public.hoop_play_context(uuid),public.hoop_play_finish(uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.hoop_play_context(uuid),public.hoop_play_finish(uuid,jsonb,boolean) to service_role;
