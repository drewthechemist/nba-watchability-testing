# Advanced backend rollout (staged, not authorized for activation)

Precondition: save installed definitions and ACLs for replaced functions, check the exact hosted schema and constraints, preserve existing feed, counters and archive, run advanced_preflight.sql. Any false gate blocks the baseline path. Confirm provider paid entitlement separately. The current trial quota stays unchanged.

Apply only missing migrations, in transactions, with collectors disabled. Dependency sequence based on the consolidated offline workflow:
1. admission_profiles.sql, goat_cadence.sql, goat_context.sql. Keep profile trial, cap 1800.
2. player_collector.sql, identity_cache.sql, player_admission.sql, player_scheduler.sql.
3. play_budget.sql, play_admission.sql, play_context.sql, play_history_read.sql, play_scheduler.sql.
4. goat_scheduler.sql, live_shutdown.sql, goat_dispatch_tick.sql. Existing scheduler_budget_pacing is a prerequisite; verify hosted function and column before installing.
5. Verify table RLS, role ACLs, service-only RPCs, disabled state, preserved counters/feed/archive. Verify no optional worker can claim in trial mode. Run advisors and compare expected baseline warnings.
6. Install compatible edge functions only after RPC verification and explicit approval. Keep existing cron command and all workers disabled until a separately bounded trial is approved.

Do not reapply bootstrap, shared budget, live observations or other already installed DDL. Do not execute test SQL against hosted database. Do not replace cron command, raise cap, select GOAT, or start automatic scheduling as part of installation. Preserve rollback definitions for all replaced functions; if rollback is required, stop all workers and restore replaced definitions before considering removal of new objects. No destructive rollback by default.

Test score-only first, then score+player, then selective plays. Confirm provider latency, admission spacing, capture, freshness, score priority, fallback, request caps and clean shutdown. Current proposed 5s/10s cadences are targets, not verified guarantees. No paid entitlement verified.
