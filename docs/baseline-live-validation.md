# Baseline live validation

Do not activate until operator approval and overlapping games are underway. Keep hosted trial profile unchanged; no paid upgrade or Netlify deployment.

## Preflight
- Verify collector, scheduler and archive are inactive, no live lease, exactly one disabled cron job, shared budget headroom >=65, and credentials present without reading their values.
- Confirm real overlapping games; record start timestamp and shared usage.
- Run backend/live_trial_start.sql only on operator approval.

## Bounded collection
- Maximum 60 dispatches, 25-minute absolute deadline. Base score model only; no momentum, player or play collectors.
- Inspect status without consuming upstream quota. Report capture count, active and overlapping observations, adjacent active gaps, publication lag, and dispatch/HTTP outcomes separately.
- Aim for >=95% capture per queued dispatch and adjacent active gaps <=45s; investigate any shortfalls, including halftime/unscorable states. Adjacent active samples do not prove uninterrupted gameplay.
- Require overlap for ranking validation; otherwise classify trial as inconclusive for switching behavior.

## Stop and evaluate
- Confirm final drain or hard deadline, disable cron and archive, verify no new collection. Preserve usage counters and last feed.
- Assess archived rankings offline; do not treat proxy excitement labels as measured fan satisfaction.
- Do not activate GOAT until paid entitlement is confirmed and baseline results reviewed.

## Stress model limitation
The successful stress simulation uses same-second admissions, fixed 60s failure backoff, continuous active slate and an operating-window reserve rather than the deployed full UTC-day reserve. It does not establish real request timing, per-game play coverage, actual provider recovery or hosted cost.
