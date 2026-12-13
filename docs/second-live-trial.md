# Second baseline live trial

Offline integration run 49165781284 passed at 70fe4b7b5841888b90889365f4e9e5c5975e0a10.

These operator scripts are baseline-only: do not apply to a GOAT-profile installation. Before application compare the installed hoop_finish definition and privileges with the original baseline. Keep the collector, scheduler and cron disabled. Save the exact installed definition as rollback evidence. The staged rollback reproduces the repository baseline, not a verified hosted backup.

After approval, apply baseline_polling_apply.sql and verify installed definition, function privileges and standby. Do not start a trial if any mismatch. During overlapping games use live_trial_start.sql (60 dispatches, 25-minute deadline). Compare mean gap <=17s, maximum <=30s, capture >=95%, no overrun, no failures, overlapping coverage. Preserve archive and identify this trial by its own timestamps. Check automatic shutdown and explicitly disable residual cron and archive controls. If regression, stop collection first and restore the saved installed definition. No schema expansion, website deployment or change to shared API quota is needed.
