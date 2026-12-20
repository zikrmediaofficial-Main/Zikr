# Egress: the build is the consumer

**Measured:** 20 December 2026, 03:00–05:00 UTC, from Supabase's own edge logs for project
`zqtssvlvmkzeeyqghqfk`, filtered to `/rest/v1`, grouped by the requester's network and by five-minute
bucket. Commit instrument: `/api/health`, polled at both ends of every window.

**Why this note exists.** The Supabase organisation is 18.27 GB into a 5 GB monthly egress
allowance and is restricted from 21 December until the cycle resets on 6 January. Every plan to
reduce egress has to start from what is actually producing it. Until now the answer was inferred
from page traffic; it is not page traffic.

## The finding

A production build makes about 25,000 REST reads. During a build, requests from GitHub's Azure
ranges are 84% of all `/rest/v1` traffic, and 97–99.8% at the peak. Our own Worker — the only
requester that is a visitor — made 1,111 requests in an hour when the build made 24,502 in
twenty-five minutes. That is about two percent.

The proof is timing, not address range. Five-minute buckets against the lifecycle of deploy run
`e242c718`:

| bucket (UTC) | total | Azure | Azure share |
|---|---|---|---|
| 04:10 | 2,826 | 1,517 | 54% |
| 04:15 | 3,101 | 2,649 | 85% |
| 04:20 (build starts 04:19:08) | 4,810 | 4,136 | 86% |
| 04:25 | 7,836 | 6,854 | 87% |
| 04:30 | 7,491 | 7,241 | 97% |
| 04:35 | 4,819 | 4,811 | 99.8% |
| 04:40 | 2,310 | 1,314 | 57% |
| 04:45 (build fails 04:45:32) | 1,868 | 146 | 8% |
| 04:50 | 6,407 | 2,546 | 40% |
| 04:55 | 3,680 | 3,026 | 82% |

The request mix follows the build's start and its failure inside a single five-minute bucket. An
address range alone could never show that; a lifecycle that starts and stops on the minute can.

## What it means for the fix

1. **Build only when content changed.** A code-only deploy should reuse the previous content
   snapshot instead of re-prerendering the whole corpus. This is the largest single lever.
2. **Bulk-fetch per table at build time.** The shapes are per-item reads; one query returning a
   hundred rows costs a fraction of a hundred queries returning one row each.
3. **Cache work still matters, but second.** The cold-cache window after a deploy is real — the
   Worker made 1,111 reads in the hour measured — but it is two percent of the problem, not the
   problem.

## What this note does not claim

- **The Amazon share (22.5%) is unnamed.** It is stable across a build hour (23.3%) and a quieter
  one (22.5%), so it is neither the build nor visitors. What is known: AWS EC2 addresses in
  `us-east-1` and `us-west-2`, a fleet rather than one host, user agent `node`, and it reads the
  application's own content tables (`videos`, `duas`, `articles`, `content_relations`, `occasions`,
  `prophets`, `battles`, `companions`, `prophet_sections`) with the same query strings the app
  emits. It is a deployment of this application running somewhere on AWS, not Supabase-internal
  maintenance traffic. Which deployment has not been identified.
- **Per-day figures are extrapolations** unless they say otherwise. One build window is one build.
- **The 80% threshold is met during the build phase, not over a whole hour.** An hour averages
  build minutes with minutes when no build ran, which is why the same data reads 67.5% in one
  hour and 84% across the build phase of another.

## How to confirm it from inside the build

`scripts/build-rest-counter.cjs` counts the REST reads each build process makes and writes them to
an artifact. When its first reading matches the Azure share above, the reading is confirmed by the
build's own testimony rather than by inference. See the accompanying README for the two env lines
and the reporting step.
