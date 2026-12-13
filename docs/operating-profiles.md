# Operating profiles (draft; not activated)

Provider documentation: https://nba.balldontlie.io/
Paid NBA GOAT: 600 requests/minute; trial: 5 requests/minute with GOAT endpoints.
Do not infer paid entitlement from successful endpoint access.

| Parameter | Trial (existing) | GOAT (proposed) |
| --- | --- | --- |
| Global admission spacing | 13 seconds | 1 second |
| Internal UTC admission cap | 1800 | 30000 |
| Target score cadence | 15 seconds | 5 seconds |
| Target all-slate live box score cadence | Off | 10 seconds |
| Play-by-play | Off | Deferred until measured |
| Budget pacing | Optional | Emergency only |

GOAT's proposed gate is intentionally 60 admissions/minute, one tenth of the advertised provider limit. No paid profile activation without operator confirmation of paid entitlement.
The current database constraints, claim lease, scheduler interval, live snapshot cadence, priority gate, and frontend freshness must be reconciled before activation. Do not change only the admission interval.
Live box scores cover current-day games; retain existing two-date games collection for overnight coverage. Validate date boundary behavior with actual responses.
Player minutes and box score records do not establish on-court status. Do not claim a player is currently playing from these alone.
All optional endpoint failures must degrade to the existing game-only feed; do not erase valid scores.
No raw provider records in public feeds or public archives.
