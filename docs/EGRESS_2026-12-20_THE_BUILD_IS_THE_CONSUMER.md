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

- **The Amazon share (22.5%) is a real reader and an unattributed writer.** See the section below:
  what it reads is proven, and what it writes could not be attributed because the log window aged
  out before the status codes were read. It is neither the build nor visitors, and it is not
  Supabase-internal maintenance traffic.
- **Per-day figures are extrapolations** unless they say otherwise. One build window is one build.
- **The 80% threshold is met during the build phase, not over a whole hour.** An hour averages
  build minutes with minutes when no build ran, which is why the same data reads 67.5% in one
  hour and 84% across the build phase of another.

## How to confirm it from inside the build

`scripts/build-rest-counter.cjs` counts the REST reads each build process makes and writes them to
an artifact. When its first reading matches the Azure share above, the reading is confirmed by the
build's own testimony rather than by inference. See the accompanying README for the two env lines
and the reporting step.

## The AWS reader: what is proven, and what is not

This is a second consumer, separate from the build. It is recorded here because the egress work
will meet it again, and because an unattributed writer to production deserves a page rather than a
sentence in a message.

**Proven, from the edge logs and from reverse DNS:**

- About 11,500 `/rest/v1` requests an hour, steady across a build hour (23.3% of the total) and a
  quieter one (22.5%), so it is neither the build nor visitor traffic.
- Every address sampled (ten of them) is plain EC2: `ec2-*.us-west-2.compute.amazonaws.com` and
  `ec2-*.compute-1.amazonaws.com` (us-east-1). A fleet, not one host. Reverse DNS names AWS and
  nothing finer, so it does not identify the platform.
- User agent `node` for 11,472 of 11,659 requests: a Node client, not a browser and not a person.
- Two AWS ASNs, not two providers: AS16509 carries the bulk reads (Cloudflare labels it "Amazon
  Data Services Ireland Limited") and AS14618 the non-GET requests ("Amazon Technologies Inc.").
- It reads the public catalogue and nothing else: `videos` 4,029, `occasions` 3,083, `duas` 1,090,
  `hadiths` 1,088, `articles` 862, `content_relations` 853, `prophets` 780, `battles` 586,
  `companions` 404, `prophet_sections` 373, `site_settings` 287, `kids_content` 157,
  `content_library` 120.
- It never touches a user-scoped or admin path. In the same hour our own Worker requested
  `profiles` 45 times, `prayer_locations` 24, `background_reminder_preferences` 24,
  `admin_role_assignments` 18, `user_preferences` 18, `prayer_preferences` 18, `admin_page_views` 8,
  `admin_audit_events` 6, `quran_reciters` 6 - and this reader requested none of them.
- Its query strings are identical to the ones this application emits, down to the literal slug
  lists. Same code, different platform.

**Proven, and it is one request:** `PATCH /rest/v1/video_generation_requests` at 04:18:12Z,
status 200, user agent `node`. That is a Node client calling PostgREST directly, so the Amazon
label is the caller and not Supabase's front door relaying a request on someone else's behalf. The
proxy explanation is dead.

**Not proven, and not to be written up as if it were:** a burst of 109 `PATCH /rest/v1/videos`
requests between 04:05:52Z and 04:07:55Z, and one to `content_cache_version` at 04:06:09Z. Their
status codes are unknown: the logs instrument keeps one hour, and by the time the status was asked
for those rows had aged out. `pg_stat_user_tables.n_tup_upd` cannot attribute them either - it is a
cumulative statistic refreshed by autovacuum and ANALYZE, it includes every other write in the
interval, and 119 row updates against 109 requests is a coincidence of magnitude, not a
correspondence. Anyone who wants to settle it needs the window while it is fresh.

**What stands today:** something of ours runs on AWS, reads production about 11,500 times an hour,
emits this application's own query strings, and never serves a user or an admin page. What it does
beyond reading is not established. It has not been identified and it should not be named until it
is.
