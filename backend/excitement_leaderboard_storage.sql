create table if not exists hoop_private.excitement_leaderboard_snapshots (
 version text not null,
 archive_through timestamptz not null,
 observations integer not null check (observations>0),
 games integer not null check (games>0 and games<=observations),
 report jsonb not null check (jsonb_typeof(report)='object' and report->>'visibility'='private' and report->>'version'=version and jsonb_typeof(report->'models')='array'),
 created_at timestamptz not null default now(),
 primary key(version,archive_through)
);
alter table hoop_private.excitement_leaderboard_snapshots enable row level security;
revoke all on hoop_private.excitement_leaderboard_snapshots from public,anon,authenticated;
grant select,insert on hoop_private.excitement_leaderboard_snapshots to service_role;
create or replace view hoop_private.excitement_leaderboard_latest with (security_invoker=true) as
select distinct on(version) version,archive_through,observations,games,report,created_at
from hoop_private.excitement_leaderboard_snapshots
order by version,archive_through desc;
revoke all on hoop_private.excitement_leaderboard_latest from public,anon,authenticated;
grant select on hoop_private.excitement_leaderboard_latest to service_role;
