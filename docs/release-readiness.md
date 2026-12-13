# Hooptensity real-user beta release gates

Updated 2026-12-13. Development only; no launch or spending authorization.

## Scope freeze
Initial beta: Tonight rankings, Live rankings, Hot Zone, watch focus and switch alerts, named star context, Player Spotlight when supported, spoiler-free replays. No accounts, prediction contests, or new scoring experiments promoted. Incumbent momentum policy remains default. No user tracking added.

## Evidence already verified
- Two bounded baseline live trials: 60/60 each, 100% capture, 80 overlap snapshots combined, max gaps 26.232s and 24.542s, zero gaps above 45s. Mean gaps 20.300s and 19.504s missed 17s target. No real fourth-quarter/clutch observations.
- Advanced database installed; security checks found no ERROR; existing pg_net extension in public warning remains.
- Hosted collectors live v11, player v1, play v1: authenticated standby requests returned HTTP 200 / skipped; no additional upstream usage. All disabled. Trial cap 1800, 218 used at last verified check. Paid entitlement NOT confirmed.
- Prior browser, scoring, historical replay and challenger tests passed; most recent momentum regression 49175999728, expiration 49175999741.
- Rollback package preserved for live v10; advanced database rollback definitions and installer are in backend.

## Gates before inviting real users
1. Exact candidate consolidated offline and browser regression success, including worker type checks and failure/recovery cases.
2. Phone review on actual iOS device: first-load experience, Tonight, Live, no-games state, stale feed, share and focus controls.
3. Validate publisher hosted dry-run, correct pregame slate, and genuine feed freshness. No fabricated live data or archive displayed as current.
4. Confirm paid NBA GOAT entitlement before enabling GOAT profile. Bounded scores-only trial first; then player and selective play trials, with automatic stop and reserve checks. Verify late-game and overlapping coverage. Do not equate synthetic results with fan satisfaction.
5. Verify autonomous operation across a full slate and idle/off-hours period: schedule rollover, budget limits, no duplicate work, failures, recovery, and emergency stop. Document actual observation cadence.
6. Verify public read-only feed access, no private schema/keys exposed, and hosted deployment settings. Netlify noindex and branch ignore remain in repo. Private beta link is not access control.
7. Make beta limitations and data freshness obvious. The operator will communicate directly with invited testers. No feedback form, analytics or accounts required.
8. Operator approves main promotion and a single Netlify deploy. Start with a small invited cohort. Before wider launch: review provider data redistribution terms, traffic/cost limits, branding, privacy and indexing decision.

## Stop conditions
Stale actionable live feed, excessive request usage, overlapping leases, incorrect or unverified game data, unexplained publish errors, or critical security regression: stop collectors, disable cron, preserve feed/usage and investigate. Do not activate automatic scheduler until explicitly approved.

## Operational policy
No experimental threshold promotion, no GOAT profile activation, no main merge or Netlify deployment without operator approval. Use mocked tests and archived data while waiting on paid entitlement.
