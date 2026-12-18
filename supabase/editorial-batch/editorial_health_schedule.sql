-- Independent private editorial monitor. Never calls a provider or posts content.
create table if not exists hoop_private.editorial_health_samples (
 checked_at timestamptz primary key,
 snapshot jsonb not null
);
alter table hoop_private.editorial_health_samples enable row level security;
revoke all on hoop_private.editorial_health_samples from public,anon,authenticated;
grant select,insert,delete on hoop_private.editorial_health_samples to service_role;
create or replace function hoop_private.editorial_health_tick()
returns void language plpgsql security invoker set search_path to '' as $$
begin
 insert into hoop_private.editorial_health_samples(checked_at,snapshot)
 values(now(),hoop_private.editorial_health_snapshot())
 on conflict(checked_at) do nothing;
 delete from hoop_private.editorial_health_samples where checked_at<now()-interval '7 days';
end;
$$;
revoke all on function hoop_private.editorial_health_tick() from public,anon,authenticated;
grant execute on function hoop_private.editorial_health_tick() to service_role;
select cron.schedule('hoop_editorial_health','*/5 * * * *','select hoop_private.editorial_health_tick()');
