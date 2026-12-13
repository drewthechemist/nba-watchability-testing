-- Offline fixture only.
create schema cron;
create table cron.job(jobname text primary key,active boolean not null);
insert into cron.job values('hoop_live_dispatch',false);
update public.hoop_api_budget set requests=218,max_requests=1800;
update public.hoop_collector set requests=120,max_requests=1800;
insert into public.hoop_feed(kind,observed_at,payload) values('live','2026-12-13 21:52:04+00','{"rankings":[],"model":"fixture"}');
insert into public.hoop_live_observations(observed_at,model,rankings) values('2026-12-13 21:52:04+00','fixture','[]');
