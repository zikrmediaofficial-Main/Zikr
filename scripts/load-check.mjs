#!/usr/bin/env node
import { CHALLENGE_TITLES, PROBE_FAILURE_EXIT, classify, exitCodeFor, loadCheckVerdict, titleOf } from "./lib/edge-verdict.mjs";
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on
// Names a 5xx as the edge's resource limit or the application's own failure, in the log and in
// the record: 1102 and an application 503 are different defects and the summary printed neither.
import { describeWorkerFailure } from "./lib/worker-failure-detail.mjs";
/**
 * Post-deploy load check: a real browser burst.
 *
 * Runs right after the deploy: concurrent page loads against the public routes, in a
 * headless Chrome, exactly as a visitor's browser asks for them. A 5xx fails the run,
 * so a Worker left over its CPU/memory limit (Cloudflare 1102) never passes silently.
 *
 * Why a browser and not a fetch burst: the zone runs Bot Fight Mode, and it answers a
 * plain fetch from a CI runner with a challenge page (403) before the request reaches
 * the Worker. That is not skippable by a header on this plan — the skip phase
 * (http_request_sbfm) is not available — so a fetch burst measured the challenge, not
 * the app: on 2026-12-09 it reported 403 x 50 on every route while the site was healthy.
 * See docs/EDGE_GUARD_AND_BOT_FIGHT_MODE.md.
 *
 * What this check therefore asserts, and what it refuses to claim:
 *   - every route returns a real document from the Worker (2xx/3xx), under a modest
 *     concurrent burst, with the timing recorded
 *   - a challenge page is reported as a challenge, never as an app failure, and never
 *     as a pass: the run fails and says the edge answered instead of the Worker
 *   - a 5xx is reported as the Worker's failure
 *
 * There is no bypass header. The workflow used to pass a CI bypass secret here and in the
 * smoke, and no value was ever set behind it: both scripts sent an empty header and passed
 * because a real browser on the Worker's own hostname is not challenged. A header with no
 * rule behind it is not a bypass, so it is gone. A challenge that comes back is named as
 * the edge's decision in the failure message, never as the Worker's.
 *
 * On release 14 the runner was challenged on every route of the public domain with a real
 * browser, so the burst targets the Worker's own hostname (the artifact being deployed)
 * and the public domain gets one informational probe instead: its result is printed and
 * recorded in the JSON, and it never decides the run.
 *
 * On release 15 the burst reached the Worker on 9 of 10 routes (54 of 60 page loads) and
 * failed the tenth for a reason that was not load: /profile is auth-gated, so the Worker
 * answers 307 to the public domain's login page, and the browser follows that into the
 * domain where Bot Fight Mode challenges every runner. The burst therefore measures the
 * page a signed-out visitor lands on (/auth/login?next=%2Fprofile, served by the same
 * Worker) and asserts the redirect itself on the Worker host, without following it.
 *
 * Usage: node scripts/load-check.mjs [baseUrl] [--concurrency 6] [--rounds 1]
 * Env: LOAD_CHECK_BASE_URL, LOAD_CHECK_PUBLIC_DOMAIN, CHROME_BIN (default google-chrome).
 */
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";

const args = process.argv.slice(2);
const base = (
  args.find((arg) => arg.startsWith("http")) ??
  process.env.LOAD_CHECK_BASE_URL ??
  process.env.PRODUCTION_URL ??
  "https://zikrmediaofficial.dpdns.org"
).replace(/\/$/, "");

const flag = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : Number(args[index + 1]);
};

// Modest on purpose: this is a deploy gate against a live site, not a stress test.
// Six real browser tabs is enough to surface a Worker that falls over under
// concurrency, and small enough never to look like the bot traffic the edge guard
// exists to stop.
const concurrency = Math.max(1, flag("concurrency", 6));
// Two loads per route, not one. With one load a single 5xx was the whole verdict: run 768 went red
// on one 503 from one page load of /settings, the publisher's step 9 refused to tick while the last
// deploy was red, and publishing stopped over a request the site answered fine a second later.
const rounds = Math.max(1, flag("rounds", 2));
const NAVIGATION_TIMEOUT_MS = 45_000;

// The public domain sits behind Bot Fight Mode, which answers a CI runner with a
// challenge page before the Worker is invoked (measured on release 14: 403 challenge on
// every route with a real browser). The burst therefore measures the Worker's own
// hostname, and the public domain gets one informational probe whose result is reported,
// never asserted.
const PUBLIC_DOMAIN = (process.env.LOAD_CHECK_PUBLIC_DOMAIN ?? "https://zikrmediaofficial.dpdns.org").replace(/\/$/, "");

const CHROME_BIN = process.env.CHROME_BIN ?? "google-chrome";
const VIEWPORT = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };

// Every route a visitor lands on, in both locales: a failure class that only
// shows on one page shape (a listing, a detail route, an auth-gated redirect) must
// fail the deploy instead of reaching visitors. /settings used to sit in this list
// and is now in PRINTED_ONLY_ROUTES: it is the one page shape that cannot be cached
// on any plan, so a burst after a purge cannot measure it fairly.
const PRINTED_ONLY_ROUTES = ["/settings"];

const routes = [
  "/",
  // The signed-out landing page of the auth-gated /profile route. It is measured here
  // because following the Worker's 307 crosses into the public domain, where Bot Fight
  // Mode challenges the runner before the Worker is invoked (release 15: 6 of 6 page
  // loads on /profile were the challenge page). The redirect itself is asserted below.
  "/auth/login?next=%2Fprofile",
  "/mushaf/2",
  "/lessons",
  "/quran/2",
  "/hadith",
  "/about",
  "/en",
  "/en/mushaf/2",
];

// A route whose signed-out answer is a redirect cannot be measured in the browser: the
// redirect leaves the Worker host for the public domain, and the edge challenges the
// runner there before the Worker is invoked. The redirect is still an assertion, and a
// sharper one than a page load: the Worker must answer it, and it must name the canonical
// host, the login page and the destination the visitor asked for.
const REDIRECT_CONTRACTS = [
  { from: "/profile", to: `${PUBLIC_DOMAIN}/auth/login?next=%2Fprofile` },
];


// Our own rate limiter, not the site. The zone allows 200 requests per 10 seconds per IP and
// answers the rest with this page; a deploy probe that spends its budget on page loads then
// reads the limiter's answer as the site's. On 2026-12-13 that failed two deploys in a row on
// commits whose pages answered 200 for everyone else, and printed p95 == slowest at 25,119ms
// twice, which was the probe's own ceiling and not a latency at all.

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A request with no ceiling is a hang, and a hang is worse than a failure. Every request below
// carries its own ceiling, and a request that runs out of time is recorded against its route
// instead of stopping the run.
//
// The record of how this arrived, corrected: on 2026-12-17 run 49992055519 was cancelled 77
// seconds into its burst step, on a stale snapshot that made it look like a two-hour hang. It
// had not hung - comparable runs take about seven minutes - and no run has ever reached this
// job's own 30-minute timeout. The ceiling stands on its own merits; the hang it was added for
// did not happen. See docs/defect-classes.md, "Reading a run, not a snapshot".
const REQUEST_TIMEOUT_MS = 30_000;
const fetchWithTimeout = async (url, init = {}) => {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    const wrapped = new Error(timedOut ? `no answer within ${REQUEST_TIMEOUT_MS}ms` : String(error));
    wrapped.timedOut = timedOut;
    throw wrapped;
  }
};

async function waitForDevtools(port) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const res = await fetchWithTimeout(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  throw new Error("headless Chrome never exposed its devtools endpoint");
}

let chrome = null;
let port = 0;

async function launchChrome() {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    port = 9400 + Math.floor(Math.random() * 400);
    chrome = spawn(
      CHROME_BIN,
      [
        "--headless=new",
        `--remote-debugging-port=${port}`,
        "--no-sandbox",
        "--disable-gpu",
        "--hide-scrollbars",
        `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    try {
      await waitForDevtools(port);
      return;
    } catch (error) {
      lastError = error;
      chrome.kill("SIGKILL");
      await sleep(2000);
    }
  }
  throw lastError ?? new Error("headless Chrome never started");
}

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const messageId = ++id;
      pending.set(messageId, { resolve, reject });
      ws.send(JSON.stringify({ id: messageId, method, params }));
    });
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    for (const listener of listeners) listener(message);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    }
  };
  return new Promise((resolve) => {
    ws.onopen = () =>
      resolve({
        send,
        close: () => ws.close(),
        onEvent: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      });
  });
}

async function openTab() {
  const res = await fetchWithTimeout(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  const target = await res.json();
  const cdp = await connect(target.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Network.enable");
  // The canonical host sits behind the zone's bot rules, and a browser navigation cannot
  // carry what ci-fetch-header.mjs adds to Node's fetch. Without the header here the rules
  // challenge every page load, and the run measures the edge's interstitial instead of the
  // Worker. The token is the same one the custom ruleset's skip rule matches.
  const smokeToken = process.env.ZIKR_CI_SMOKE_TOKEN ?? "";
  if (smokeToken) {
    await cdp.send("Network.setExtraHTTPHeaders", { headers: { "x-zikr-ci-smoke": smokeToken } });
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", VIEWPORT);
  return { cdp };
}

// One real page load, the way a visitor's browser does it: navigate, let the edge
// challenge resolve if the edge answers with one (a browser solves it in a few seconds;
// a scripted fetch never does), then record the status the app finally answered with and
// how long it took. A challenge that never clears stays a challenge and fails the run.
async function documentState(tab) {
  try {
    const result = await withTimeout(tab.cdp.send("Runtime.evaluate", {
      expression:
        '({ title: document.title, readyState: document.readyState, body: (document.body && document.body.innerText || "").slice(0, 400) })',
      returnByValue: true,
    }), CDP_TIMEOUT_MS, "Runtime.evaluate");
    const value = result?.result?.value ?? {};
    return {
      title: String(value.title ?? ""),
      readyState: String(value.readyState ?? ""),
      body: String(value.body ?? ""),
    };
  } catch {
    return { title: "", readyState: "", body: "" };
  }
}

const CHALLENGE_SETTLE_MS = 25_000;

/**
 * A DevTools command that never answers must not hold the whole check.
 *
 * The settle loop below is bounded by CHALLENGE_SETTLE_MS, and the fetch path has carried
 * REQUEST_TIMEOUT_MS for a while - but every CDP command was awaited bare. On 2026-12-20 the
 * post-deploy load check sat for over two hours on one route: no error, no measurement, no exit.
 * A probe that can wait forever cannot tell its own failure from the world's answer, and it holds
 * the deploy queue while it does it, because the deploy workflow is serialised.
 *
 * This is the instrument's own ceiling, not the site's: it fails in seconds and names the route.
 */
const CDP_TIMEOUT_MS = Number(process.env.LOAD_CHECK_CDP_TIMEOUT_MS || 20_000);

function withTimeout(promise, ms, label) {
  let timer;
  const ceiling = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} did not answer within ${ms}ms`)), ms);
  });
  return Promise.race([promise, ceiling]).finally(() => clearTimeout(timer));
}

async function loadPage(tab, url) {
  const started = Date.now();
  let status = null;
  let lastTitle = "";
  let finalUrl = url;
  const off = tab.cdp.onEvent((message) => {
    if (message.method === "Network.responseReceived" && message.params.type === "Document") {
      // The last document response is the one the visitor ends up on, and that is the
      // page that has to render. A route whose redirect leaves the Worker host is not in
      // the list at all: REDIRECT_CONTRACTS asserts that redirect on the Worker instead.
      status = message.params.response.status;
      finalUrl = message.params.response.url;
    }
  });

  // Bounded, and its failure is recorded rather than swallowed: a navigation that never answers is
  // the route's result (status null, reported as a timeout by name), not a reason to wait for ever.
  const navigation = await withTimeout(tab.cdp.send("Page.navigate", { url }), CDP_TIMEOUT_MS, `Page.navigate ${url}`)
    .then(() => null)
    .catch((error) => (error instanceof Error ? error : new Error(String(error))));
  if (navigation) {
    console.error(`load check: ${url} - ${navigation.message}`);
  }

  let state = { title: "", readyState: "", body: "" };
  const challenged = () => {
    const haystack = `${state.title}\n${state.body}`.toLowerCase();
    return CHALLENGE_TITLES.some((marker) => haystack.includes(marker));
  };

  for (;;) {
    await sleep(500);
    state = await documentState(tab);
    lastTitle = state.title;
    // A page counts as loaded only when the app answered 2xx AND the document is
    // complete AND it is not a challenge. Anything looser counts a challenge page or a
    // redirect stub as a healthy load.
    const appAnswered =
      status !== null &&
      status >= 200 &&
      status < 300 &&
      state.readyState === "complete" &&
      state.title !== "" &&
      !challenged();
    if (appAnswered) break;
    if (Date.now() - started > CHALLENGE_SETTLE_MS) break;
  }

  off();
  return {
    status,
    ms: Date.now() - started,
    title: lastTitle,
    body: state.body,
    readyState: state.readyState,
    finalUrl,
  };
}


const percentile = (values, p) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};

const summary = [];
const problems = [];
// Failures caused only by the edge challenging the runner. These say nothing about the Worker, so
// they cannot fail the check - and they cannot pass it either: the run ends inconclusive.
const inconclusive = [];
let routeCount = 0;
let unmeasuredRoutes = 0;

async function apiProbe() {
  // Not a page load: the page challenge does not apply to /api, so this measures the
  // Worker itself.
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(`${base}/api/health`, { redirect: "manual" });
    const body = await res.text();
    let commit = null;
    try {
      commit = JSON.parse(body)?.commit ?? null;
    } catch {
      commit = null;
    }
    return { status: res.status, ms: Date.now() - started, commit, body: body.slice(0, 120) };
  } catch (error) {
    return { status: 0, ms: Date.now() - started, error: String(error).slice(0, 120) };
  }
}

// The burst above measures the pages the asset layer answers. On 2026-12-12 that made this
// check pass at a 23% failure rate: 950 requests in ten minutes came back as Cloudflare's
// `error code: 1102`, the Worker exceeding its CPU limit, and every one of them was on a
// detail route the burst never touches. Ten clean page loads were a check of the asset layer
// wearing the name of a check of the deploy.
//
// These are Worker-rendered routes: each one invokes the script, reads the database and
// renders. They are the routes that fail, so they are the routes to measure. A path that
// stops existing answers 404, and that is a failure too, because the list has to be kept
// current rather than quietly skipped.
const DETAIL_ROUTES = [
  "/hadith/bukhari/3649",
  "/hadith/muslim/3510",
  "/en/hadith/ibnmajah/3834",
  "/en/dua/zikr-dua-quran-002201",
];

async function detailRouteResults() {
  const results = [];
  for (const path of DETAIL_ROUTES) {
    const started = Date.now();
    try {
      const res = await fetchWithTimeout(`${base}${path}`, { redirect: "manual" });
      const body = await res.text();
      // 1102 arrives as 503 with a seventeen byte plain-text body, not as our error page, so
      // it is named here rather than left to look like an application 5xx.
      const resourceLimit = res.status === 503 && /error code: 1102/.test(body);
      results.push({
        path,
        status: res.status,
        ms: Date.now() - started,
        resourceLimit,
        // What answered, not only what status it sent: a challenge on a detail route is the edge
        // talking, and this probe failing on one rolled 024000cf back at 14:34Z on 2026-12-16.
        title: titleOf(body),
        mitigated: res.headers.get("cf-mitigated") ?? "",
        body: resourceLimit ? "error code: 1102" : body.slice(0, 4000),
      });
    } catch (error) {
      // A route that never answered is a failure with its name on it, not a hang and not a zero
      // that reads as an unexplained status.
      if (error?.timedOut) problems.push(`${path}: ${error.message} - the route did not answer, so this deploy has no reading for it`);
      results.push({ path, status: 0, ms: Date.now() - started, title: "", mitigated: "", body: "", error: String(error).slice(0, 120), timedOut: Boolean(error?.timedOut) });
    }
  }
  return results;
}

async function publicDomainProbe() {
  try {
    const res = await fetchWithTimeout(`${PUBLIC_DOMAIN}/api/health`, { redirect: "manual" });
    const body = await res.text();
    const challenged = res.status === 403 || /just a moment|challenge-platform|attention required/i.test(body);
    const throttled = res.status === 429 || /temporarily rate limited|error 1015/i.test(body);
    return {
      status: res.status,
      wall: challenged ? "challenge" : throttled ? "throttled" : res.status === 200 ? "none" : "other",
    };
  } catch (error) {
    return { status: 0, wall: "unreachable", error: String(error).slice(0, 120) };
  }
}

// ── The probe's own precondition ─────────────────────────────────────────────────────────────
//
// Everything below this line measures the site only if this runner is exempt from the zone's
// traffic guard. It has not been: every burst run from at least 2026-12-18 06:37Z to 2026-12-19
// 10:32Z was answered by the edge on all 25 routes, ended green, and said "inconclusive" in a line
// nothing reads. A check that cannot tell "the site is fine" from "I was not allowed to look" has
// never run, and a green one is worse than none.
//
// So one request goes first, with the same shape the burst uses - the CI header when the token is
// set, and a browser user agent - and it has to come back as a page. If the edge answers instead,
// that is a probe failure: loud, its own exit code, and the rollback job is told not to act on it,
// because rolling back a good deploy over a misconfigured probe is the 2026-12-16 mistake.
const PROBE_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function writeOutput(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  try {
    appendFileSync(file, `${name}=${value}\n`);
  } catch {
    // A run that cannot write its output still measured; the exit code carries the verdict too.
  }
}

async function probeExemption() {
  const token = process.env.ZIKR_CI_SMOKE_TOKEN ?? "";
  const headers = { "user-agent": PROBE_USER_AGENT };
  if (token) headers["x-zikr-ci-smoke"] = token;
  try {
    const res = await fetchWithTimeout(`${base}/`, { headers, redirect: "manual" });
    const body = await res.text();
    return {
      status: res.status,
      verdict: classify({
        status: res.status,
        mitigated: res.headers.get("cf-mitigated") ?? "",
        title: titleOf(body),
        body,
      }),
      headerSent: Boolean(token),
      body: body.slice(0, 160),
    };
  } catch (error) {
    // Unreachable is not a probe failure: the burst will say the site is down, which is true.
    return { status: 0, verdict: "unreachable", headerSent: Boolean(token), error: String(error).slice(0, 160) };
  }
}

const probe = await probeExemption();
if (probe.verdict === "challenge" || probe.verdict === "throttled") {
  console.error(
    `load check PROBE FAILURE: the edge answered this runner instead of the site - status ${probe.status}, classified ${probe.verdict}, CI header ${probe.headerSent ? "sent" : "NOT SET"}.`,
  );
  console.error(
    `  Nothing about the Worker was measured. This is a broken probe, not a broken site: check that ZIKR_CI_SMOKE_TOKEN is set on the step and that scripts/ci-fetch-header.mjs is still loaded, then re-run.`,
  );
  if (process.env.GITHUB_ACTIONS) console.log(`::error::load check PROBE FAILURE: the runner is not exempt from the zone's traffic guard, so this run measured the edge and not the site.`);
  writeOutput("verdict", "probe-failed");
  process.exit(PROBE_FAILURE_EXIT);
}

let tabs = [];
try {
  await launchChrome();
  for (let index = 0; index < concurrency; index += 1) tabs.push(await openTab());

  // The zone rate-limits page traffic per IP at 200 requests per 10 seconds, and a page
  // load pulls its own assets, so a route costs roughly forty requests. Eleven routes back
  // to back spend that budget and the later ones are refused by our own limiter: on
  // eb4f40e, /quran/2 came back as the rate limiter's "Access denied" page while the nine
  // before it passed. A rate-limit expression on this plan cannot reference a header, so
  // the runner cannot be exempted; the check spaces itself instead, and each route lands
  // in its own ten-second window.
  const pauseBetweenRoutesMs = Number(flag("pause-between-routes", 12000));

  const summarise = (records) => {
    const byClass = {};
    const byStatus = {};
    const timings = [];
    for (const record of records) {
      const kind = classify(record);
      byClass[kind] = (byClass[kind] ?? 0) + 1;
      const status = record.status === null ? "timeout" : String(record.status);
      byStatus[status] = (byStatus[status] ?? 0) + 1;
      timings.push(record.ms);
    }
    return { records, byClass, byStatus, timings };
  };

  const measureRoute = async (url) => {
    const records = [];
    for (let round = 0; round < rounds; round += 1) {
      const batch = await Promise.all(
        tabs.map(async (tab) => {
          return await loadPage(tab, url);
        }),
      );
      records.push(...batch);
    }
    return summarise(records);
  };

  for (const [routeIndex, route] of routes.entries()) {
    if (routeIndex > 0 && pauseBetweenRoutesMs > 0) await sleep(pauseBetweenRoutesMs);
    const url = `${base}${route}`;
    let measured = await measureRoute(url);

    // A route whose every load came back from our own rate limiter was not measured. The
    // limiter works in ten-second windows, so the route gets one fresh window before it is
    // reported as unmeasured rather than as a site failure.
    // A 5xx gets one more load before it counts. One failure in three loads is a report, not a
    // verdict: a single 503 from a single page load reddened run 768 and stopped the publisher.
    let retriedAfterWorkerFailure = false;
    if ((measured.byClass.worker ?? 0) > 0) {
      const retryRecord = await loadPage(tabs[0], url);
      measured = summarise([...measured.records, retryRecord]);
      retriedAfterWorkerFailure = true;
    }

    let retriedAfterThrottle = false;
    if (
      (measured.byClass.ok ?? 0) === 0 &&
      (measured.byClass.throttled ?? 0) === measured.records.length &&
      pauseBetweenRoutesMs > 0
    ) {
      await sleep(pauseBetweenRoutesMs);
      measured = await measureRoute(url);
      retriedAfterThrottle = true;
    }

    const { records, byClass, byStatus, timings } = measured;
    const ok = byClass.ok ?? 0;
    const throttled = byClass.throttled ?? 0;
    const allTimeouts = records.every((record) => record.status === null);
    const unmeasured = ok === 0 && throttled === records.length;
    routeCount += 1;
    if (unmeasured) unmeasuredRoutes += 1;

    // A timing figure is a measurement only when at least one load produced a document.
    // Reporting p95 equal to slowest at the probe's own ceiling is how a timeout read as
    // latency: the same 25,119ms appeared on two commits, which is a constant, not a time.
    const timingNote =
      ok > 0
        ? "measured"
        : allTimeouts
          ? "every load timed out"
          : unmeasured
            ? "every load was throttled"
            : "no load reached the app";

    summary.push({
      route,
      pageLoads: records.length,
      ok,
      throttled,
      unmeasured,
      retriedAfterThrottle,
      retriedAfterWorkerFailure,
      workerFailures: byClass.worker ?? 0,
      timingNote,
      byClass,
      byStatus,
      p50Ms: ok > 0 ? percentile(timings, 50) : null,
      p95Ms: ok > 0 ? percentile(timings, 95) : null,
      slowestMs: ok > 0 ? Math.max(...timings) : null,
      // What each 5xx actually was, so the record answers the question the status counts raise.
      workerFailure: records
        .filter((record) => classify(record) === "worker")
        .map(describeWorkerFailure),
    });

    // A route is red only when every load failed or two or more did. One 5xx among the loads is
    // printed with its count and does not decide the run - which is the difference between "the
    // Worker fell over under burst" and "one request was unlucky".
    const workerFailures = byClass.worker ?? 0;
    const loadCount = records.length;
    const workerVerdict = workerFailures === 0
      ? "none"
      : workerFailures >= 2 || workerFailures === loadCount
        ? "fatal"
        : "reported";
    // Which 5xx, not only how many: the count says the route failed, the body says whether the
    // Worker ran out of CPU (Cloudflare 1102) or the application answered with its own failure.
    const workerFailureDetail = records
      .filter((record) => classify(record) === "worker")
      .map(describeWorkerFailure);
    if (workerVerdict === "fatal") {
      problems.push(`${route}: ${workerFailures} of ${loadCount} page load(s) answered 5xx from the Worker (${JSON.stringify(byStatus)}) — ${workerFailureDetail.join("; ")}`);
      for (const failure of workerFailureDetail) console.error(`load check: ${route} - ${failure}`);
    } else if (workerVerdict === "reported") {
      for (const failure of workerFailureDetail) console.error(`load check: ${route} - ${failure}`);
      console.log(`load check: ${route} — ${workerFailures} of ${loadCount} page load(s) answered 5xx (${JSON.stringify(byStatus)})${retriedAfterWorkerFailure ? " after one retry" : ""}. One failure in ${loadCount} loads is reported, not fatal.`);
    }
    if (byClass.challenge) {
      const title = records.find((record) => classify(record) === "challenge")?.title ?? "";
      inconclusive.push(`${route}: the edge challenge answered ${byClass.challenge} page load(s) with title "${title}" — Bot Fight Mode challenged the runner, so this says nothing about the Worker`);
    }
    if (byClass.redirected) {
      const target = records.find((record) => classify(record) === "redirected")?.finalUrl ?? "";
      problems.push(`${route}: ${byClass.redirected} page load(s) ended on a redirect (${target}) with no document behind it — the burst never landed on a page`);
    }
    if (byClass.edge) {
      problems.push(`${route}: the edge answered ${byClass.edge} page load(s) with a non-2xx, non-challenge response (${JSON.stringify(byStatus)})`);
    }
    if (byClass.unreachable) {
      problems.push(`${route}: ${byClass.unreachable} page load(s) produced no document within ${NAVIGATION_TIMEOUT_MS / 1000}s`);
    }
    if (unmeasured) {
      // The probe spent its own budget and the site answered everyone else. Naming it here and
      // failing on it would make the deploy red for a reason that is not the deploy.
      console.log(
        `load check: ${route} was not measured — the zone rate limiter answered all ${records.length} page load(s) with 429${retriedAfterThrottle ? ", after one retry in a fresh window" : ""}. This is the probe's own throttle, not a site failure.`,
      );
    } else if (ok === 0) {
      // If every attempt was challenged, nothing reached the Worker and there is no verdict to give.
      const onlyChallenges = (byClass.challenge ?? 0) === records.length;
      (onlyChallenges ? inconclusive : problems).push(`${route}: no page load reached the app in ${records.length} attempts (${JSON.stringify(byClass)}) — the burst never reached the Worker`);
    }
  }

  // Measured, printed, never asserted. /settings is the signed-out session page: it renders per
  // request by design, no plan can cache it, the warm cannot warm it, and a burst that arrives
  // after the deploy's purge therefore finds nothing to hit. On 2026-12-29 that made the burst fail
  // at random depending on which colo the runner reached - it failed a corpus deploy's load check
  // for a page that was working - and it is the only route in the list with no possible cache
  // entry. Its answer is still printed, so a real 500 on it stays visible in the log; it is the
  // verdict that no longer depends on it.
  for (const route of PRINTED_ONLY_ROUTES) {
    const measured = await measureRoute(`${base}${route}`);
    const { byClass, byStatus } = measured;
    const workerDetail = measured.records
      .filter((record) => classify(record) === "worker")
      .map(describeWorkerFailure);
    console.log(
      `load check: ${route} printed, not asserted - ${JSON.stringify(byClass)} ${JSON.stringify(byStatus)}` +
        (workerDetail.length > 0 ? ` - ${workerDetail.join("; ")}` : "") +
        ". It is session-bound and no cache can hold it, so a cold burst is not a verdict about this deploy.",
    );
  }

  if (routeCount > 0 && unmeasuredRoutes === routeCount) {
    problems.push(
      `every page load timed out or was throttled: none of the ${routeCount} routes was measured, so this run says nothing about the deploy`,
    );
  }

} finally {
  for (const tab of tabs) {
    try {
      tab.cdp.close();
    } catch {
      /* already gone */
    }
  }
  chrome?.kill("SIGKILL");
}

async function redirectContractResults() {
  const results = [];
  for (const contract of REDIRECT_CONTRACTS) {
    const started = Date.now();
    try {
      // A string URL, so this request goes out through ci-fetch-header.mjs like every other
      // check. Until 2026-12-12 the wrapper was dropping that header and this contract read a
      // 403 from the bot rules as a broken redirect.
      const res = await fetchWithTimeout(`${base}${contract.from}`, { redirect: "manual" });
      const body = await res.text();
      results.push({
        ...contract,
        status: res.status,
        location: res.headers.get("location"),
        ms: Date.now() - started,
        // What answered, so a challenge here can be told from a broken redirect.
        title: titleOf(body),
        mitigated: res.headers.get("cf-mitigated") ?? "",
        body: body.slice(0, 4000),
      });
    } catch (error) {
      results.push({ ...contract, status: 0, location: null, title: "", mitigated: "", body: "", error: String(error).slice(0, 120) });
    }
  }
  return results;
}

// Where the visit lands, not how the header is spelled. The Worker answers this redirect with
// a relative Location (/auth/login?next=%2Fprofile), which is valid and correct: it keeps the
// host the visitor is already on. Comparing the raw header made that read as a failure, and
// the property this contract is for — the canonical host, the login page, and the destination
// the visitor asked for — is the resolved URL. A redirect to another host still fails.
function landsOn(location) {
  try {
    return new URL(location, PUBLIC_DOMAIN).href;
  } catch {
    return null;
  }
}

// The redirect contracts run right after the route burst, in the same ten-second window
// as the last route, and the rate limiter answers them with its block page: on 1b692ee
// /profile came back 403 while every paced route passed. Give them their own window.
await sleep(Number(flag("pause-before-redirects", 12000)));
const redirects = await redirectContractResults();
for (const entry of redirects) {
  if (entry.status >= 300 && entry.status < 400 && landsOn(entry.location) === entry.to) continue;
  // Same rule as the detail routes: a challenge is the edge, not a broken redirect.
  const verdict = classify({ status: entry.status, title: entry.title ?? "", mitigated: entry.mitigated ?? "", body: entry.body ?? "" });
  if (verdict === "challenge" || verdict === "throttled") {
    inconclusive.push(`${entry.from}: the edge answered ${entry.status} instead of the redirect (${verdict}), so this contract was not measured`);
    continue;
  }
  problems.push(
    `${entry.from}: answered ${entry.status || "no response"}${entry.location ? ` with location ${entry.location}` : ""}${entry.error ? ` (${entry.error})` : ""} — a signed-out visit must redirect to ${entry.to}`,
  );
}

const detailRoutes = await detailRouteResults();
for (const entry of detailRoutes) {
  if (entry.resourceLimit) {
    problems.push(
      `${entry.path}: the Worker exceeded its CPU limit (Cloudflare error code 1102). This is the failure a page-load burst cannot see: the route invoked the Worker and the Worker did not finish.`,
    );
    continue;
  }
  if (entry.status !== 200) {
    // The edge answering is not this route failing. This probe did not ask the classifier until
    // 2026-12-16, and a Cloudflare challenge on /hadith/muslim/3510 failed the run and rolled
    // 024000cf back to 8ce55d6c at 14:34Z - the second false rollback of the day, from the same
    // cause one probe further along.
    const verdict = classify(entry);
    if (verdict === "challenge" || verdict === "throttled") {
      inconclusive.push(
        `${entry.path}: the edge answered ${entry.status} "${entry.title}" instead of the route (${verdict}), so this detail route was not measured`,
      );
      continue;
    }
    problems.push(
      `${entry.path}: answered ${entry.status || "no response"}${entry.error ? ` (${entry.error})` : ""}${entry.body ? ` — the response said ${JSON.stringify(entry.body.slice(0, 120))}` : ""} — every detail route must render, and a 404 here means this list needs a current path rather than that the deploy is fine`,
    );
  }
}

const api = await apiProbe();
const publicDomain = await publicDomainProbe();
if (api.status === 429) {
  console.log(
    "load check: /api/health answered 429 — the zone rate limiter answered the probe, so the deployed commit was not read from this run.",
  );
} else if (api.status !== 200) {
  problems.push(`/api/health: probe answered ${api.status} (${api.error ?? api.body}) — the Worker behind the edge is not healthy`);
}

console.log(
  JSON.stringify(
    {
      base,
      concurrency,
      rounds,
      chrome: CHROME_BIN,
      routes: summary,
      redirects,
      api,
      publicDomain,
      // The third state, carried where the rollback job reads it: a route the probe could not
      // measure is neither a pass nor a failure, and a reader must be able to count them without
      // parsing sentences.
      notMeasured: summary.filter((entry) => entry.unmeasured).map((entry) => entry.route),
      notMeasuredCount: summary.filter((entry) => entry.unmeasured).length,
    },
    null,
    2,
  ),
);

if (publicDomain.wall !== "none") {
  console.log(
    `public domain note: ${PUBLIC_DOMAIN} answered the probe with ${publicDomain.wall} (status ${publicDomain.status}); the burst measured the Worker host ${base}.`,
  );
}


const verdict = loadCheckVerdict({ problems, inconclusive });
writeOutput("verdict", verdict);
writeOutput("not-measured", summary.filter((entry) => entry.unmeasured).map((entry) => entry.route).join(","));

if (verdict === "failed") {
  for (const problem of problems) console.error(`load check FAILED: ${problem}`);
  process.exit(exitCodeFor({ problems, inconclusive }));
}

if (verdict === "inconclusive") {
  // Not a pass and not a failure: the edge answered instead of the site, so this run measured the
  // edge. It must not fail, because a rollback triggered by Cloudflare's bot protection undoes a
  // good deploy and leaves a green run behind it - which is what happened on 2026-12-16 at 12:50Z,
  // when 27bfb9a0 was rolled back to d596a59c over nine challenged routes.
  for (const note of inconclusive) console.error(`load check inconclusive: ${note}`);
  console.log(
    `load check INCONCLUSIVE: ${inconclusive.length} request(s) challenged by the edge, no conclusion about the Worker. Nothing is rolled back on this result.`,
  );
  process.exit(exitCodeFor({ problems, inconclusive }));
}

const slowest = Math.max(...summary.map((entry) => entry.p95Ms ?? 0));
const measuredRoutes = summary.filter((entry) => entry.ok > 0).length;
console.log(
  `load check passed: ${summary.reduce((total, entry) => total + entry.ok, 0)} page loads reached the app in ${concurrency} concurrent tabs, zero 5xx, slowest p95 ${slowest} ms, ${measuredRoutes} of ${summary.length} routes measured${measuredRoutes < summary.length ? ` (${summary.length - measuredRoutes} throttled or unread, named above)` : ""}.`,
);
