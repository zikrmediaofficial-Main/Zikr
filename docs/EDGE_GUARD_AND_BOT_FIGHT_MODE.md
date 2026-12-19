# The edge guard, Bot Fight Mode, and what they do to the deploy checks

Written 2026-12-09 after release 13, where the post-deploy load check failed on every
route with `403 x 50` while the site itself was healthy.

## Status, 2026-12-12: Bot Fight Mode is off

Read from the API at 19:39Z on 2026-12-12: `bot_management` reports
`fight_mode: false` and `enable_js: false`. This document had said it was on since
9 December, and nobody re-read the zone, so the sentence below was describing a
state that no longer existed. The custom rules in `http_request_firewall_custom`
are the only bot defence on this zone right now.

That is also why the scripted-client rule now blocks instead of challenging: a
challenge only costs a client that cannot solve it, and the clients eating the
quota solve it and carry on. Verified bots are excluded structurally, with
`not cf.client.bot`, not by a user-agent string.

Bot Fight Mode is to be turned back on after the quota reset at 00:00Z on
2026-12-13 and measured for a day against a baseline taken while it was off. The
test is whether the volume falls without real readers being challenged. Do not
re-enable it during an outage: with the daily cap masking every effect the
measurement says nothing, and a global challenge during an outage is the worst
possible moment to discover that it hurts real visitors.

## What the zone runs

Three custom rules in the `http_request_firewall_custom` ruleset
(`scripts/apply-edge-traffic-guards.mjs` owns them):

1. `skip` — the CI deploy smoke bypass. Fires on the header
   `x-zikr-ci-smoke` carrying the shared secret, with `action_parameters`
   `{"ruleset": "current"}`.
2. `block` — anything sending that exact `Chrome/158.0.0.0` string, as of
   2026-12-12. It was a `managed_challenge` before that; the crawler fleet solved
   challenges faster than the Worker could afford to serve them, so the action
   became a block. Because the rule is an `eq` on the whole string it also blocks
   our own cloud browser, which presents the same user agent.
3. `managed_challenge` — scripted clients (`HeadlessChrome`, `node`, `python`,
   `Go-http-client`, `curl`, or no user agent) on GET, off `/api/`.

Underneath those, the zone ran **Bot Fight Mode** (`bot_management`) on
2026-12-09 (`fight_mode: true`, `enable_js: true`), and it is what stood between
the Worker and the bot farm behind the 1027 outages on 2026-12-08. It is off as of
2026-12-12; see the status section above.

## Why the bypass header does not get a scripted fetch through

The skip rule's `{"ruleset": "current"}` skips the rest of the custom ruleset, so
rule 3 stops challenging a runner that presents the header. It does **not** skip Bot
Fight Mode, which is a managed phase and is evaluated separately. The phase that
would let a skip rule reach it, `http_request_sbfm`, is not available on this plan:
the API answers `unknown phase "http_request_sbfm"`.

So from a CI runner:

- a scripted `fetch` (Node, curl, python) is challenged and gets a 403 challenge page
  before the Worker is ever invoked, header or no header;
- a real browser executing JavaScript passes.

This is the honest state of the edge, not a bug to work around. Turning Bot Fight
Mode off to make a check green would trade the outage protection for a green tick.

## What the checks do instead

- `scripts/load-check.mjs` is a **real browser burst**: six headless Chrome tabs, one
  page load each per round, on the public routes in both locales. It records the
  document status the edge answered with and the time to the load event, and it fails
  when a route never reached the app. Its failure messages name the wall: the edge
  challenge, the Worker (5xx), an unreachable document, or the edge answering
  something else.
- The browser tabs present the same header, and only because rule 3 challenges a
  headless user agent by construction (`HeadlessChrome` is in its expression). The
  header skips that ruleset and nothing else: Bot Fight Mode is evaluated separately,
  cannot be skipped on this plan, and still answers with a challenge when it does not
  like the runner's IP. Every page load is therefore classified, and a challenge is
  reported as the edge's decision, never as the Worker's failure. A page counts as
  loaded only when the app answered 2xx, the document is complete, and the title and
  body are not a challenge page.
- The `/api/health` probe inside the load check stays a plain `fetch` with the same
  header: `/api/` is not a page load, and the header keeps that measurement on the
  Worker.
- `scripts/postdeploy-smoke.mjs` keeps presenting the header for the same reason: it
  drives a real browser for the pages, and the header keeps the non-page requests off
  the scripted-client rule.

Measured on release 14 (run 48247721628, 2026-12-09): the GitHub runner was answered
with a challenge page on **every** route of the public domain, six tabs per route, with
the CI bypass header and a real headless Chrome. The check named the wall correctly and
failed the deploy gate, which is what it is for. Since then both post-deploy checks run
against the Worker's own hostname, and the public domain gets one informational probe
whose result is printed and never decides the run.

Measured on release 15 (run 48252512776): 54 of 60 page loads reached the Worker, and the
route that failed was not load. `/profile` is auth-gated, so the Worker answers `307` to
the public domain's login page, and the browser follows that redirect into the domain
where the challenge lives. The burst therefore measures the page a signed-out visitor
lands on (`/auth/login?next=%2Fprofile`, served by the same Worker) and asserts the `307`
itself with a non-following `fetch` against the Worker host, so the auth-gated route keeps
an assertion instead of becoming a route the burst cannot see.

Measured from a datacenter IP on 2026-12-09: `https://zikr.mediaofficial.workers.dev`
answers every route 200 with no challenge, while `https://zikrmediaofficial.dpdns.org`
answers a challenge page to a scripted client, to a headless Chrome, and to a headless
Chrome presenting the header once the IP has been scored. So a runner that fails the
burst on a challenge is telling the truth about the edge, and the same app is
reachable at the Worker's own hostname.

## What the edge does not cache

A Cache Rule (`http_request_cache_settings`, `set_cache_settings`) matches requests
but stores nothing for this app, because Cloudflare does not put Worker-generated
responses through the edge cache. Measured on 2026-12-09 between 06:15Z and 06:27Z:

| cache status | requests | what they were |
| --- | --- | --- |
| `none` | 7,773 | every page route (`/`, `/hadith`, `/quran`, `/mushaf/2`, `/kids`, `/articles/*`, `/battles/*`, `/admin`, `/api/*`) |
| `hit` | 534 | `/_next/static/*`, `/sw.js`, `/branding/*` only |
| `miss` | 5 | `/_next/static/*` |
| `dynamic` | 2 | an external timings proxy |

The Worker already sends `s-maxage=2, stale-while-revalidate` on `/hadith` and gets no
edge hits from it. Caching for this app therefore belongs inside the Worker, through
the Cache API, with the bypass decided in code. Note also that the regex operator in
rules expressions is Business-only (`not entitled: the use of operator Matches`); path
matching on this plan is `starts_with`.

## The CI bypass that was never there

On 2026-12-11 the deploy passed `SMOKE_BYPASS_TOKEN` to the load check and the smoke,
and the repository held no secret of that name: the variable arrived empty, both
scripts sent an empty header, and both passed because a real browser on the Worker's
own hostname is not challenged. Nothing was measuring the header, so nothing noticed.

Release 16 removed it. The load check and the smoke no longer present a bypass header
at all, and the workflow no longer passes one. The admin data probe uses its own
secret, `ADMIN_HEALTH_TOKEN`, which the deploy provisions onto the admin Worker and
checks for a value before use, because it exists to prove a service-role read, not to
pass an edge rule.

If a real edge bypass is ever needed, it gets built with its Cloudflare rule in the
same change: the rule in `scripts/apply-edge-traffic-guards.mjs`, the token supplied
at apply time, and the step that presents it, together. A secret with no rule behind
it is a header that buys nothing.

## Record: a temporary IP allow on the zone (2026-12-09)

To find out whether an IP Access rule can bypass Bot Fight Mode at all, one
`whitelist` (allow) rule was added to the zone for the address this work was running
from, `35.95.122.233`, at 08:31:26 EET. It was deleted at 08:31:42 EET, sixteen
seconds later. Nothing else was opened.

What it established: with the allow rule in place, `/api/health` and `/hadith` answered
200 to a scripted client that had been getting the 403 challenge page seconds earlier.
So an IP Access allow rule does bypass Bot Fight Mode, and a challenged runner means
the runner's IP reputation, not something structural in the rules.

Why it was not kept: allowlisting the GitHub Actions ranges would need roughly fifty
CIDRs, and the free plan allows a handful of access rules. The rule was removed and the
zone is back to the state it was in before the test.

## Verification browsers, and the user agent they must present

Written 2026-12-12, after a day when our own checks were reading the block page
and reporting it as the site.

Any browser or script that verifies the live site presents this exact string:

    Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 ZikrVerify/1.0

Why that shape:

- It does not match rule 2's `eq` on the `Chrome/158.0.0.0` string, so it is not
  blocked by the rule that was written for the crawler fleet. No zone rule was
  changed to make this work, and none should be: the free plan allows five custom
  rules and the zone is at five.
- The trailing `ZikrVerify/1.0` token makes our own traffic identifiable in the
  logs instead of indistinguishable from a reader.

Rules for anyone writing a firewall rule or a verification client after this:

1. No block rule may be written with `eq` on the `ZikrVerify/1.0` string, or on a
   UA that carries it. A block keyed on our own marker is a block on our own
   verification.
2. Do not add a `skip` rule for verification traffic. The existing CI bypass
   already skips the whole `http_request_firewall_managed` phase and
   `http_request_sbfm` for a request carrying `x-zikr-ci-smoke`, which is wider
   than intended; widening it further is the wrong direction.
3. The UA override must be set where it reaches the request header. On the cloud
   browser that is the config that carries a real UA override, not the default.

Measured on 2026-12-12, against `/spiritual-ai`: the `Chrome/158.0.0.0` string
returned the Cloudflare 403 block page, the same string with `x-zikr-ci-smoke`
returned 200, and the same string with `Chrome/131.0.0.0` returned 200. So the
block is the user agent alone, not the address and not the managed ruleset.

## One classifier, and every check that asks the live edge

Written 2026-12-16, after the edge rolled back a good deploy. Bot Fight Mode challenged a
GitHub runner on nine routes, `scripts/load-check.mjs` called those app failures, and the
rollback job put `27bfb9a0` back to `d596a59c` at 12:50Z while the deploy run stayed green.
Four checks had been deciding the same question on their own, and each got it wrong
differently: the load check failed on a challenge, the guard passed silently on one, the
freshness check read one as staleness, and the visible-text check read one as a page with
no text.

So the verdict lives in one module, `scripts/lib/edge-verdict.mjs`, and a response is one
of three things:

- **pass** - the site answered (`ok`, `redirected`);
- **fail** - our Worker answered badly, or nothing answered (`worker`, `unreachable`, `edge`);
- **inconclusive** - the edge answered instead of the site (`challenge`, `throttled`). It
  must not fail, because a failure here rolls back a deploy that is fine; and it must not
  read as a pass, because then a real outage hides behind the same silence. An inconclusive
  run exits 0, says so in a line of its own, and adds a warning annotation in Actions.

The edge's own `cf-mitigated: challenge` header is checked before the page's words, so a
restyled interstitial is still recognised as the edge and not as the site.

The rule for anything new: a script that talks to the live edge and decides pass or fail
gets its verdict from that module. `scripts/tests/edge-verdict.test.mjs` proves every caller
both ways against a local server that answers like the edge, like a broken Worker and like
the site, and it fails if a caller imports a name the module does not export.

| script | asks the edge | decides | a challenge |
| --- | --- | --- | --- |
| `scripts/load-check.mjs` | yes, browser burst | deploy gate | inconclusive |
| `scripts/postdeploy-guard.mjs` | yes | deploy gate, rollback | inconclusive (was: a silent pass) |
| `scripts/check-static-freshness.mjs` | yes | nightly | inconclusive (was: "this page is stale") |
| `scripts/check-visible-text.mjs` | yes | instrument | inconclusive (was: "this page has no text") |
| `scripts/postdeploy-smoke.mjs` | yes | deploy job | fails, and names 403/429 as the edge |
| `scripts/verify-en-arabic.mjs` | yes | nightly | fails, named as "nothing was measured" |
| `scripts/verify-admin-assets-served.mjs` | yes, assets | deploy job | fails, with an `::error::` naming the token or the rate limit |
| `scripts/verify-production-smoke.mjs` | yes | release | fails, as `HTTP 403` |
| `scripts/verify-live-chrome.mjs` | yes, browser | nightly | fails loudly on purpose, and warns when the token is missing |
| `scripts/contrast-sweep.mjs` | yes, browser | nightly, preview | already separates a refusal from a page failure |
| `scripts/audit-hadith-text.mjs` | whatever base it is given; a local build in CI | its own audit | would read a challenge as "no quotation", so it is not pointed at the canonical host |

`scripts/postdeploy-smoke.mjs` is the next caller to route. It runs in the deploy job and a
challenge there fails a deploy that is fine, which is the same shape as the freshness check,
but its sections (signed-out sweep, session, admin) each need their own answer to what a
challenge means before it moves.

These never ask the site and need nothing from the classifier: `scripts/ci-fetch-header.mjs`
(adds the header, decides nothing), `scripts/last-good-deployment.mjs` (the Cloudflare API),
`scripts/apply-edge-traffic-guards.mjs` (the zone's rules), `scripts/resource-gate.mjs` (the
npm registry), `scripts/check-workflow-heartbeats.mjs` (the Actions API),
`scripts/verify-supabase-production.mjs` and `scripts/verify-supabase-edge-health.mjs`
(Supabase), `scripts/verify-ramadan-streams.mjs` (the stream origins).

The deploy workflow's own `curl` steps are the last place a status code decides on its own.
They probe `/api/` routes, which the scripted-client rule does not cover, so a challenge
there shows up as a 403 in the step's own message rather than as a silent pass - but they
belong in the same place eventually, and they are not scripts.

## Not yet answered: which of these nothing ever runs

#772 nearly shipped a load check that dies at import - a caller importing a name the module
never exported - and no workflow in this repository runs `scripts/load-check.mjs`, so no gate
could have seen it. A script nothing executes is a script that can be wrong and green at the
same time, and the load check is not the only candidate: it runs only inside a deploy.

Which scripts in `scripts/` are never invoked by any workflow, any step of the test chain or
any other script has not been worked out. When someone does, the answer belongs here, and the
first thing to do with it is give each one either a caller or a note saying why it has none.

## 2026-12-19: the shape rule blocked our own smoke runs from installing the service worker

Between 2026-12-12 and 2026-12-19 the scripted-client and crawler-shape rules blocked
`/sw.js` for every headless browser that did not carry the CI bypass header. Our own smoke
and contrast runs load the page WITH the header, so the page rendered - but the browser's
own service-worker fetch is made by the browser, not by the page, and cannot carry a custom
header. It was refused 403, and the service worker never installed.

Measured, not assumed. In the clean hour 12:34Z-13:34Z on 19 Dec every `/sw.js` request in
the zone log was a 403 from a HeadlessChrome user agent, 36 of 36, while every real browser
that asked for it - Chrome 158 on Linux, Windows Chrome, Android Chrome, a Redmi webview -
was served 304 or 200. The addresses behind the 403s were the same ones loading pages
successfully with the bypass header: our CI.

The consequence is the part worth keeping: no smoke run in that week exercised offline
behaviour or service-worker update, and that is the surface the Android app's whole argument
rests on.

The fix exempts four paths from both rules - `/sw.js`, `/sw-prayer-times-cache.js`,
`/manifest.json`, `/manifest.webmanifest`. The second one is not decoration: `sw.js` calls
`importScripts("/sw-prayer-times-cache.js")` at evaluation time, so exempting only `/sw.js`
left the worker failing with "ServiceWorker script evaluation failed". That was found by
asking the browser whether a registration existed rather than by reading a 200 off the
network: the first attempt returned 200 on `/sw.js` and still registered nothing.

Proved with a headless Chrome driven over CDP, loading the page exactly as CI does - bypass
header on the document and its assets, bare requests for the worker and its import. Before:
`getRegistrations()` empty. After: one registration at `https://zikrmediaofficial.dpdns.org/`.

`scripts/apply-edge-traffic-guards.mjs` still carries its own 2026-12-12-era copy of these
rules and has drifted from what the zone actually runs; running it would replace the live
rules with that older set and undo this exemption. Reconciling the script with the zone is
its own piece of work, and until it is done the script is not the source of truth it says it
is.
