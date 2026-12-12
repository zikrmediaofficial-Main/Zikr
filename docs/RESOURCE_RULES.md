# Resource rules

The user's rule, in his words: nothing may cause heavy consumption or burn the free tier, free
alternatives must be found wherever they exist, and the development stays current and organised.
That is five rules below. Each one has the incident behind it, because a rule with no reason gets
deleted by the first person who finds it inconvenient.

Enforcement has three parts, and they are not interchangeable:

| Where | What | Blocks? |
| --- | --- | --- |
| `scripts/resource-gate.mjs` in the Quality Gate | unbounded reads, polling under the floor, writes in a loop, dependency weight from the npm registry | yes, the job goes red |
| `.github/pull_request_template.md` | the same five rules as boxes a human fills with numbers before approving | no, it is what a reviewer reads |
| `scripts/resource-usage.mjs` daily | Supabase row volume, Cloudflare requests, Cloudinary storage and bandwidth, from the providers | yes, on a ceiling |

Ceilings and their reasons live in one place: `scripts/resource-budget.json`. A number there
without a `why` is a bug.

## 1. Every change is measured before and after, and a change over a ceiling does not ship

**Incident.** On 2026-12-10 the public Worker was rejected with
`10021 Script startup exceeded CPU time limit` at 37,227 KiB raw / 5,084 KiB gzip, on source that
had deployed hours earlier. The budget that was supposed to catch it was 32 MB against a platform
limit of 64 MiB and 1,000 ms startup, and it was checking a number that stood in for startup CPU
without measuring it. On 2026-12-12 it failed a deploy at 32.41 MB with 47 MiB of headroom left.

**What is measured, and where.** Worker bytes are exact: `verify-public-bundle.mjs` reads the built
handler. Startup time is exact only when the bundle is uploaded: the deploy prints it, and
`startup-lab` samples it. Neither is available in the source gate, which does not build the app, so
the bundle check runs where a build exists rather than being faked in the pull request.

**Be honest about the two that are not per-pull-request.** Supabase read and write volume and
Cloudflare requests are daily volumes. One pull request does not move them, and a per-PR figure for
them would be invented. They are measured daily, from the provider's own counters, and stored in
`scripts/resource-usage-latest.json` so the next run has a real "before". A gate that is right about
three things and silent about two is worth more than one that pretends about all five.

## What a spent allowance does and does not mean

On 2026-12-12 the Workers daily invocation allowance was gone (128,301 against 100,000) and the site
still answered a normal visitor: a plain iPhone-Safari fetch of `/` returned 200 with 221 KB. The
public Worker's own invocation count for the last two hours of that day was **zero** while requests
kept being served, because the edge cache and the static asset layer answer without invoking the
Worker.

Two things follow, and both matter the next time someone panics about the allowance:

1. **The product is not down when the invocation count is spent.** A visitor gets a working site.
   What degrades is anything that must run Worker code: server-rendered pages on a cache miss, the
   API, the admin surface.
2. **A zero invocation count is not evidence that traffic stopped**, and a request count is not a
   bill. Read both, and read the cache and asset behaviour with them, before concluding anything
   about what a number means.

## 2. The gate blocks; it does not warn

A warning that lets the change through is a suggestion, and we already know which one we had: the
32 MB budget was green for months while the bundle grew past the point that took the site down.

`scripts/resource-gate.mjs` exits non-zero on a finding. There is no warn-only mode and no
`continue-on-error`. The escape hatch is deliberately visible and deliberately annoying: a line
reading `// resource-gate: bounded <reason>` exempts one finding, and it has to name the bound it is
claiming, because an exemption without a bound is the rule being deleted quietly.

## 3. Any new service needs a free tier that genuinely covers our use, with the arithmetic shown

**Incident.** Services have been added here without the arithmetic, and the bill arrives as a
throttled endpoint rather than an invoice: on 2026-12-12 the zone served 190,095 requests in one
day against a free allowance of 100,000, and the site answered 429 to its own checks for hours.

The pull request template asks for the free-tier limit, our expected use, and the division. Paid
only with a written reason at the point of decision, not in a comment three weeks later.

## 4. No new dependency without its weight measured, both bundle and install

**Incident.** Two dependencies added for one feature grew the public handler by 765 KB in a single
merge (#277), and the only reason it was found is that a deploy failed. Nobody had measured it,
because nothing asked.

The gate reads `dist.unpackedSize` and the direct dependency count from the npm registry for every
package the pull request adds. The ceiling is 512 KB unpacked and three packages per pull request,
both in `scripts/resource-budget.json`.

## 5. No unbounded query, no polling under the floor, no repeated writes where one would do

**Incident.** PostgREST answers a select with no bound with up to 1,000 rows, so one forgotten
`.limit()` is a thousand rows per request on every open client. A poll interval multiplies by the
number of clients the same way. A write inside a loop turns a batch of 200 into 200 round trips and
200 rows of write volume.

The gate catches all three in added code: a `.select(` with no `.limit`/`.range`/`.single`/key
filter within its chain, a `setInterval` under 60 seconds, and an insert/upsert/update/delete inside
a loop. Existing surfaces are fixed as they are touched, which is why the rule reads the diff and
not the whole tree: a gate that fails on code the author never edited is a gate people turn off.

## What this does not cover yet

- Worker CPU time and startup are sampled by `startup-lab` and printed by the deploy, not gated on
  every pull request. Wiring `scripts/resource-gate.mjs bundle` into a pull-request build is the
  next step, and it needs a baseline recorded from main.
- Android and iOS build size is not measured at all.
- The daily job records a number; it does not yet say which route spent it. Attribution per route
  needs the zone's request logs, not the daily totals.
