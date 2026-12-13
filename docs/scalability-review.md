# Scalability review — 2026-12-13
Current frontend polls public Supabase feed directly; upstream NBA calls are managed separately. Visitor growth therefore increases database reads, not upstream admissions.
## Planning assumptions
30 days/month, one 10-minute live session per daily visitor, 5 KB per response, five-second polling. Payload size is assumed, not measured. Excludes headers, initial loads, pregame/replay, background traffic, compression, compute and storage.
Daily visitors | Monthly reads | Egress GB | Pro egress overage USD
100 | 360000 | 1.8 | 0
1000 | 3600000 | 18 | 0
10000 | 36000000 | 180 | 0
100000 | 360000000 | 1800 | 139.50
Supabase Free 5 GB uncached egress; Pro 250 GB, $0.09/GB overage where allowed. Sources: https://supabase.com/kb/faqs/platform/egress-cost and https://supabase.com/docs/guides/platform/manage-your-usage/egress . Netlify credit plans meter site requests, bandwidth and deploys separately: https://www.netlify.com/pricing/ . Current account plan and remaining allowances unverified.
## Recommendation
Before launch measure actual response sizes and query rate. At higher traffic use a shared CDN-cached public snapshot with short TTL, preserve observed_at and stale-data rejection, and keep private control tables inaccessible. Do not proxy through metered functions per visitor without measuring costs. Compare cache hit ratio, origin load, latency, request credits and failure behavior before selecting a delivery provider. Do not deploy or upgrade without approval.
