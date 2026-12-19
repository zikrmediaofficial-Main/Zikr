# The 1102s are concentrated in the two minutes after a deploy

Measurement note, 19 Dec 2026. Documentation only: this branch changes no workflow, no
wrangler config and no CPU limit. It records what was measured and proposes two fixes for
review.

## What was measured

Instrument: Cloudflare GraphQL `workersInvocationsAdaptive`, script `zikr`, five-minute
buckets, dimension `status`. Deployment times from
`GET /accounts/{account}/workers/scripts/zikr/deployments`.

The deployment that became live during the window:

```
version   d8a07764-6ee
source    wrangler
created   2026-12-19T15:15:41.696Z
```

The hour it landed in, every five-minute bucket:

```
bucket                killed  success  clientDisconnected
2026-12-19T15:00:00Z       0        4                 0
2026-12-19T15:05:00Z       0        2                 0
2026-12-19T15:10:00Z       0        3                 0
2026-12-19T15:15:00Z      51      446                 0   <- version live at 15:15:41, 19s in
2026-12-19T15:20:00Z      54      285                 0
2026-12-19T15:25:00Z       0      165                 0
2026-12-19T15:30:00Z       0      115                 1
2026-12-19T15:35:00Z       0        1                 0
2026-12-19T15:40:00Z       0        6                 0
2026-12-19T15:45:00Z       0        6                 0
2026-12-19T15:50:00Z       0        6                 0
2026-12-19T15:55:00Z       0      100                 0
TOTAL                    105     1139                 1
```

105 killed of 1,245 invocations in the hour, 8.4%. 836 of those 1,245 (67.1%) are inside
the two buckets that follow the version change, and those two buckets carry every one of
the 105 kills. The buckets before the deploy carry 9 invocations between them; the buckets
after the burst carry 284 and no kills.

The 14:00Z hour before it: 679 invocations, zero kills.

## The kill signature

Killed rows in that hour report `cpuTime` p50 of exactly 10,000us and p99 10,974us.
Invocations that succeeded in the same hour report p50 12,075us, p99 23,763us.

Two consequences:

- A kill at exactly 10,000us is a kill at the ceiling, not at some fraction of it. It is the
  same signature as every other kill measured on 18 and 19 Dec, and it argues against a
  plan or limit change: a raised threshold would show up as killed rows reporting the new
  number.
- Successful rows report CPU time far above the ceiling (p99 in the hundreds of
  milliseconds on both days), so success quantiles cannot be used to reason about where
  the ceiling is. Only killed rows can.

## What this does not show

It does not show which client made the killed requests. `workersInvocationsAdaptive` has
no user-agent, path or caller dimension, so the 105 cannot be split into the deploy's own
post-deploy steps (load check, smoke gate, contrast sweeps) and first visitors arriving on
a cold isolate.

What is known about the traffic in those buckets: the deploy's post-deploy steps run
immediately after the upload, inside the same two buckets, and an earlier burst today
(11:07-11:18Z) was measured then as the contrast sweeps. That is consistent with the
kills being largely ours, and it is not proof of it.

## Proposal 1 - warm what the deploy touches, after the upload and before the sweeps

#1299 established the ordering purge -> health guard -> warm -> probes for the pre-deploy
path. The same ordering is missing after the upload: the deploy publishes, then runs its
checks against isolates that have never served a request, and those checks are the traffic
in the two buckets where every kill happens.

Change: after the upload and before the first post-deploy check, request each route the
post-deploy checks touch once, so the cold cost is paid by the deploy instead of by the
first visitor. Deterministic, cheap, and it does not depend on cache state.

The route list should be derived from the same list the sweeps use, not written a second
time, so a route added to the sweeps is warmed without anyone remembering to add it.

## Proposal 2 - make our own requests identifiable

This is the more important one, because it is the failure mode behind the 14:05 correction
on the error-rate report: our probes arrived as ordinary traffic, nothing subtracted them,
and the site looked twenty times worse than it was.

Change: every request a deploy-originated step makes carries a stable marker, and every
report that computes a rate reports it both with and without marked traffic.

Open design question, and it is real: a header alone does not make the request identifiable
in this dataset. `workersInvocationsAdaptive` cannot break down by header, so the marker
has to be recorded somewhere the report can read - a Workers Logs field emitted by the
Worker when it sees the marker, an Analytics Engine dataset, or a probe-side ledger. The
choice between those is the first thing to settle; picking one and writing the report
against it is the change.

## Do not

- Do not raise the CPU limit. The limit is not the defect; paying cold-start cost on a
  visitor's request is.
- Do not warm by hitting the same URL repeatedly: one request per route is the point, and
  repetition measures the warm path, not the cold one.
