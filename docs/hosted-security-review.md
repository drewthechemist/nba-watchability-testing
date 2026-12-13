# Hosted security review — 2026-12-13

Read-only catalog inspection: all six Hooptensity tables have RLS enabled; anon/authenticated can read only hoop_feed and cannot write any inspected table. All ten inspected Hooptensity functions are invoker functions with no anon/authenticated execute privilege. Private scheduler schema is inaccessible to those roles. Advisor: zero errors, one pg_net extension-in-public warning and five intentional RLS-without-policy informational findings.

Outstanding: net.http_get and net.http_post grant execute to anon/authenticated, and net schema usage is granted. This is a least-privilege gap, not proof of external HTTP reachability. Review actual exposed schemas, function grants, queue table privileges, and cron execution role; stage a narrow revoke and rollback test before changing hosted permissions. Do not relocate non-relocatable extensions. No live database changes made.

Trial preflight observed collector, scheduler and archive disabled, zero active live cron jobs, 1741 admissions remaining. GOAT migrations remain staged, not covered by this hosted review. Review repository visibility, historical secret exposure and archived data rights before launch.
