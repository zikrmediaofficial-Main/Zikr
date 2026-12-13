# Resource rules

The user's rule, in his words: nothing may cause heavy consumption or burn the free tier, free
alternatives must be found wherever they exist, and the development stays current and organised.
That is five rules below. Each one has the incident behind it, because a rule with no reason gets
deleted by the first person who finds it inconvenient.

Enforcement has three parts, and they are not interchangeable:

| Where | What | Blocks? |
| --- | --- | --- |
| `scripts/resource-gate.mjs` in the Quality Gate | unbounded reads, polling under the floor, writes in a loop, prefetch beyond the viewport, timers with no visibility gate, an undeclared cache policy or per-view cost on a new route, dependency weight from the npm registry | yes, the job goes red |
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
claiming, because an exemption without a bound is the rule being deleted quietly. Until 2026-12-13
the hatch was documented here and read by none of the route findings, which is the defect it exists
to prevent in other people's checks: the route checks read it now, and it exempts the ceiling rather
than the declaration.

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

The count is the install cost and the ceiling is the shipping cost, so they do not cover the same
packages. A devDependency is installed in CI and erased at build: never installed in production and
never bundled, which means weighing it against a ceiling about what ships measures something that
does not ship. It is counted toward the three-package limit and printed with its weight, and it is
not weighed against 512 KB. Until 2026-12-13 the rule weighed both, which is how a type-only
package (`@types/three`, 1.9 MB of type declarations) came to read as a 1.9 MB shipping decision.

**A package over the ceiling.** The ceiling is where a package needs a written reason rather than a
review comment, so the budget file accepts a named exception with its reason and a scope, and the
scope is checked rather than trusted. `client-only` means every import of the package has a
`"use client"` module between it and the app router: the gate reads the whole tree on every run and
fails `dependency/server-reachable` when an import of the package appears in a server component, a
route handler, or anywhere a server entry can reach. A library that must not reach the server is
worth a rule that keeps proving it has not, and an exception with no check attached would be this
rule deleted quietly. `three` is the one entry, and it is there because the taxi game is drawn with
it.

## 5. No unbounded query, no polling under the floor, no repeated writes where one would do

**Incident.** PostgREST answers a select with no bound with up to 1,000 rows, so one forgotten
`.limit()` is a thousand rows per request on every open client. A poll interval multiplies by the
number of clients the same way. A write inside a loop turns a batch of 200 into 200 round trips and
200 rows of write volume.

The gate catches all three in added code: a `.select(` with no `.limit`/`.range`/`.single`/key
filter within its chain, a `setInterval` under 60 seconds, and an insert/upsert/update/delete inside
a loop. Existing surfaces are fixed as they are touched, which is why the rule reads the diff and
not the whole tree: a gate that fails on code the author never edited is a gate people turn off.


## 6. Nothing consumes for nothing

The user's requirement, in his words: make sure this is enforced before anything can consume
anything for nothing.

**Incident, 2026-12-12.** The Workers free allowance of 100,000 invocations a day ran out at about
19:24Z and every uncached route answered Error 1027 until midnight UTC. That took the admin panel
and the public site's login and dynamic pages with it, while cached pages kept answering 200 and
looked fine. The account had spent 128,323 invocations by then. The dashboard counter had crossed
100,000 at 10:50Z, five and a half hours earlier, and read healthy the entire time.

What the measurement showed, and why each rule below follows from it:

- 122,715 of the 128,323 were the public Worker; the admin took 5,323, which is 4.1%. On the three
  days earlier in the week when the site went dark, the admin took 115, 41 and 20 requests against
  130,000 a day. The admin was never the cause, so a rule aimed at it would have missed.
- What reached the Worker were content pages: `/quran/*` 9,575, `/kids*` 5,082, `/sections*` 4,350,
  `/dua*` 3,779, `/library/*` 3,733, `/scholars` and `/companions` and `/prophets` 3,548,
  `/battles*` 3,035, `/videos*` 1,965, `/mushaf/*` 2,490, plus a 20,139 long tail. Every one of
  them is a page that renders through the Worker on a cache miss.
- One Android phone in Alexandria spent 12,769 requests in two hours, about 1.8 a second, because
  the offline pack could never complete and the client retried it every sixty seconds. Sustained,
  that single reader spends about 150,000 invocations a day, on their own battery and data.

**6a. A new route declares its cache policy.** A page or a route handler that renders through the
Worker with no cache policy costs an invocation per view, and the person adding it should say so
out loud rather than discover it at the end of the day. The gate requires one of
`export const revalidate = <seconds>`, `export const dynamic = "force-static"`, a `Cache-Control`
header, or `// resource-gate: cache <policy> <why>`, on any `page.tsx` or `route.ts` the pull
request adds.

**6b. No prefetch beyond what is on screen.** Next already prefetches what is in the viewport. An
explicit `prefetch` pulls routes the reader may never reach, and each one is an invocation. The gate
fails an added `prefetch` prop that is not `prefetch={false}` and any `router.prefetch(`, unless the
line carries `// resource-gate: visible <why it is on screen>`.

**6c. No polling that is not visibility gated.** A tab nobody is looking at should not be polling.
The gate fails an added `setInterval` that has no `document.visibilityState`, `document.hidden`,
`visibilitychange` or `useDocumentVisibility` in the block around it, unless it carries
`// resource-gate: visible <why it must run in the background>`. This is a second rule next to the
60-second floor, not a replacement: the floor catches a fast poll, this catches a poll that never
stops.

**6d. A new route declares its per-view cost, in requests and bytes.** `// resource-gate: cost
requests=<n> bytes=<n>` on the route file. The gate checks that the declaration exists and that both
numbers fit `route.maxRequestsPerView` and `route.maxBytesPerView`. It does not measure them: a
per-pull-request measurement without a build would be an invented number, which is the mistake this
file exists to avoid. The measured comparison is the daily job's, below.

The exemption is only honest because the declaration survives it: a force-static route still has to
state its requests and bytes, and the gate prints the line, so the number stays visible and a
reviewer can argue with it. If the declared cost of a force-static route ever climbs, that is a
separate conversation, and it is not something the exemption covers.

The declaration is required on every new route, and the ceiling is not. A route that carries
`export const dynamic = "force-static"` is rendered to a file at build time, so a view costs no
Worker invocation: the requests a browser makes for it are asset fetches, which the zone counts as
free and unlimited, and its bytes are fixed at build time. The gate reads that export from the route
itself and prints a `route/cost-asset-layer` line naming the declared numbers, so the cost is still
in the file and in the diff while the invocation ceiling, which is about crawlers turning URLs into
invocations, is left to the routes it describes. On 2026-12-13 the two تيار routes were the first to
use it: 13 requests and 269,721 bytes, pre-rendered, and no invocation per view.

Every failure names the rule and the file, and says what to do rather than only what is wrong. A
gate that says what to do gets fixed; a gate that prints a count gets ignored.

## What this does not cover yet

- Worker CPU time and startup are sampled by `startup-lab` and printed by the deploy, not gated on
  every pull request. Wiring `scripts/resource-gate.mjs bundle` into a pull-request build is the
  next step, and it needs a baseline recorded from main.
- Android and iOS build size is not measured at all.
- The daily job records a number; it does not yet compare a route's declared per-view cost against
  what that route actually spent. The data exists (the zone's `httpRequestsAdaptiveGroups` groups by
  `clientRequestPath`, and that is how the 12 December split was measured), but mapping a route file
  to its URL is not automatic yet, so 6d checks the declaration and the budget, not the reality.
- The offline-pack retry loop that one device spent 12,769 requests in two hours on is fixed in the
  client, not by this gate. The gate's 6c rule stops the next one being written.
