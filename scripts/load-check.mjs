#!/usr/bin/env node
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
 * The CI bypass header is presented on the page loads and on the /api/health probe. It
 * skips the custom ruleset, which challenges a headless user agent by construction; it
 * does not and cannot skip Bot Fight Mode. A challenge that still comes back is named as
 * the edge's decision in the failure message, never as the Worker's.
 *
 * On release 14 the runner was challenged on every route with the bypass header and a
 * real browser, so the burst targets the Worker's own hostname (the artifact being
 * deployed) and the public domain gets one informational probe instead: its result is
 * printed and recorded in the JSON, and it never decides the run.
 *
 * On release 15 the burst reached the Worker on 9 of 10 routes (54 of 60 page loads) and
 * failed the tenth for a reason that was not load: /profile is auth-gated, so the Worker
 * answers 307 to the public domain's login page, and the browser follows that into the
 * domain where Bot Fight Mode challenges every runner. The burst therefore measures the
 * page a signed-out visitor lands on (/auth/login?next=%2Fprofile, served by the same
 * Worker) and asserts the redirect itself on the Worker host, without following it.
 *
 * Usage: node scripts/load-check.mjs [baseUrl] [--concurrency 6] [--rounds 1]
 * Env: LOAD_CHECK_BASE_URL, CHROME_BIN (default google-chrome),
 *      SMOKE_BYPASS_TOKEN for the page loads, the /api probe and the redirect contracts
 *      (value never printed).
 */
import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const base = (
  args.find((arg) => arg.startsWith("http")) ??
  process.env.LOAD_CHECK_BASE_URL ??
  process.env.PRODUCTION_URL ??
  "https://zikr.mediaofficial.workers.dev"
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
const rounds = Math.max(1, flag("rounds", 1));
const NAVIGATION_TIMEOUT_MS = 45_000;

// The public domain sits behind Bot Fight Mode, which answers a CI runner with a
// challenge page before the Worker is invoked (measured on release 14: 403 challenge on
// every route, with the bypass header and a real browser). The burst therefore measures
// the Worker's own hostname, and the public domain gets one informational probe whose
// result is reported, never asserted.
const PUBLIC_DOMAIN = (process.env.LOAD_CHECK_PUBLIC_DOMAIN ?? "https://zikrmediaofficial.dpdns.org").replace(/\/$/, "");

const BYPASS_HEADER = "x-zikr-ci-smoke";
const bypassToken = process.env.SMOKE_BYPASS_TOKEN?.trim() ?? "";
const bypassHeaders = bypassToken ? { [BYPASS_HEADER]: bypassToken } : {};

const CHROME_BIN = process.env.CHROME_BIN ?? "google-chrome";
const VIEWPORT = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };

// Every route a visitor lands on, in both locales: a failure class that only
// shows on one page shape (a client page such as /settings, a listing, a detail
// route) must fail the deploy instead of reaching visitors.
const routes = [
  "/",
  "/settings",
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

// Titles a challenge page uses. Cloudflare's interstitial is not an app failure and
// not a pass either: the run fails and names it.
const CHALLENGE_TITLES = [
  "just a moment",
  "attention required",
  "checking your browser",
  "verify you are human",
  "access denied",
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForDevtools(port) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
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
  const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  const target = await res.json();
  const cdp = await connect(target.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Network.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", VIEWPORT);
  // The CI bypass header goes on the page loads too, and only because the custom
  // ruleset challenges a headless user agent by construction ("HeadlessChrome" is in
  // rule 3). It skips that ruleset, nothing else: Bot Fight Mode is evaluated
  // separately, cannot be skipped on this plan, and still answers with a challenge if
  // it does not like the runner. That is why every record is classified below and a
  // challenge is reported as the edge's decision rather than the app's failure.
  if (bypassToken) {
    await cdp.send("Network.setExtraHTTPHeaders", { headers: { [BYPASS_HEADER]: bypassToken } });
  }
  return { cdp };
}

// One real page load, the way a visitor's browser does it: navigate, let the edge
// challenge resolve if the edge answers with one (a browser solves it in a few seconds;
// a scripted fetch never does), then record the status the app finally answered with and
// how long it took. A challenge that never clears stays a challenge and fails the run.
async function documentState(tab) {
  try {
    const result = await tab.cdp.send("Runtime.evaluate", {
      expression:
        '({ title: document.title, readyState: document.readyState, body: (document.body && document.body.innerText || "").slice(0, 400) })',
      returnByValue: true,
    });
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

  await tab.cdp.send("Page.navigate", { url }).catch(() => {});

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

function classify(record) {
  const haystack = `${record.title ?? ""}\n${record.body ?? ""}`.toLowerCase();
  const challenge = CHALLENGE_TITLES.some((marker) => haystack.includes(marker));
  if (record.status === null) return "unreachable";
  if (record.status >= 500) return "worker";
  if (challenge) return "challenge";
  if (record.status >= 200 && record.status < 300) return "ok";
  if (record.status >= 300 && record.status < 400) return "redirected";
  return "edge";
}

const percentile = (values, p) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};

const summary = [];
const problems = [];

async function apiProbe() {
  // Not a page load: the page challenge does not apply to /api, and CI presents the
  // bypass header so this measures the Worker behind the wall.
  const started = Date.now();
  try {
    const res = await fetch(`${base}/api/health`, { headers: bypassHeaders, redirect: "manual" });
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

async function publicDomainProbe() {
  try {
    const res = await fetch(`${PUBLIC_DOMAIN}/api/health`, { headers: bypassHeaders, redirect: "manual" });
    const body = await res.text();
    const challenged = res.status === 403 || /just a moment|challenge-platform|attention required/i.test(body);
    return { status: res.status, wall: challenged ? "challenge" : res.status === 200 ? "none" : "other" };
  } catch (error) {
    return { status: 0, wall: "unreachable", error: String(error).slice(0, 120) };
  }
}

let tabs = [];
try {
  await launchChrome();
  for (let index = 0; index < concurrency; index += 1) tabs.push(await openTab());

  for (const route of routes) {
    const url = `${base}${route}`;
    const records = [];
    for (let round = 0; round < rounds; round += 1) {
      const batch = await Promise.all(
        tabs.map(async (tab) => {
          return await loadPage(tab, url);
        }),
      );
      records.push(...batch);
    }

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

    summary.push({
      route,
      pageLoads: records.length,
      ok: byClass.ok ?? 0,
      byClass,
      byStatus,
      p50Ms: percentile(timings, 50),
      p95Ms: percentile(timings, 95),
      slowestMs: Math.max(...timings),
    });

    if (byClass.worker) {
      problems.push(`${route}: ${byClass.worker} page load(s) answered 5xx from the Worker (${JSON.stringify(byStatus)}) — the app failed under burst`);
    }
    if (byClass.challenge) {
      const title = records.find((record) => classify(record) === "challenge")?.title ?? "";
      problems.push(`${route}: the edge challenge answered ${byClass.challenge} page load(s) with title "${title}" — Bot Fight Mode challenged the runner, so this says nothing about the Worker`);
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
    if ((byClass.ok ?? 0) === 0) {
      problems.push(`${route}: no page load reached the app in ${records.length} attempts (${JSON.stringify(byClass)}) — the burst never reached the Worker`);
    }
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
      const res = await fetch(`${base}${contract.from}`, { headers: bypassHeaders, redirect: "manual" });
      results.push({
        ...contract,
        status: res.status,
        location: res.headers.get("location"),
        ms: Date.now() - started,
      });
    } catch (error) {
      results.push({ ...contract, status: 0, location: null, error: String(error).slice(0, 120) });
    }
  }
  return results;
}

const redirects = await redirectContractResults();
for (const entry of redirects) {
  if (entry.status >= 300 && entry.status < 400 && entry.location === entry.to) continue;
  problems.push(
    `${entry.from}: answered ${entry.status || "no response"}${entry.location ? ` with location ${entry.location}` : ""}${entry.error ? ` (${entry.error})` : ""} — a signed-out visit must redirect to ${entry.to}`,
  );
}

const api = await apiProbe();
const publicDomain = await publicDomainProbe();
if (api.status !== 200) {
  problems.push(`/api/health: probe answered ${api.status} (${api.error ?? api.body}) — the Worker behind the edge is not healthy`);
}

console.log(
  JSON.stringify(
    { base, concurrency, rounds, chrome: CHROME_BIN, routes: summary, redirects, api, publicDomain },
    null,
    2,
  ),
);

if (publicDomain.wall !== "none") {
  console.log(
    `public domain note: ${PUBLIC_DOMAIN} answered the probe with ${publicDomain.wall} (status ${publicDomain.status}); the burst measured the Worker host ${base}.`,
  );
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`load check FAILED: ${problem}`);
  process.exit(1);
}

const slowest = Math.max(...summary.map((entry) => entry.p95Ms));
console.log(
  `load check passed: ${summary.reduce((total, entry) => total + entry.ok, 0)} page loads reached the app in ${concurrency} concurrent tabs, zero 5xx, slowest p95 ${slowest} ms.`,
);
