# Hooptensity beta release readiness

Audit date: 2026-12-13. Audited development tip: 42ae2a0aa4c5a2f7e405704289ecb651d0ed9dcc. Main was 31 commits behind with no divergence and 20 changed files. This document does not authorize deployment.

## Verified offline gates
- Browser regression including mobile viewports and WebKit: run 49160363853 passed.
- Player Spotlight dedicated assertions: run 49160265382 passed.
- Individual achievement thresholds and combined rankings: run 49160084145 passed.
- Historical/synthetic scoring acceptance: run 49159052236 passed.
- Momentum expiration and collector tests: run 49157485905 passed.
- Sustained Heat and recommendation stability: runs 49157379006 and 49159136104 passed.
- Named star attribution and publisher validation: previously passed; rerun consolidated offline suite before promotion.

## Outstanding gates
- Consolidated offline integration on exact release candidate.
- Physical phone review; browser emulation is not a physical-device test.
- Hosted publisher dry-run including attributed predictions.
- Controlled live overlap validation: fresh coverage >=95%, active observation gaps <=45 seconds, budget cap and clean shutdown. Do not start without operator approval. Historical observation archive was empty at last read-only audit; model superiority remains unproven.
- Confirm hosted Netlify settings and preview behavior; repo build-ignore rule and noindex are not proof of hosted configuration.
- Review deployment order and compatibility of collector changes, feed publisher, pregame workflow and frontend before any main merge.
- Obtain explicit approval before deploying, merging main, or spending additional NBA API credits.

## Release policy
Keep production unchanged until approved. Preserve incumbent scoring until real observations support a challenger. No automated production activation from this checklist.
