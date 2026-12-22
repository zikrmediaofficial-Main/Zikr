#!/usr/bin/env node
/**
 * Post-deploy smoke: signed-out and signed-in checks on a phone viewport.
 *
 * Runs after `wrangler deploy` and fails the run when the site answers any route
 * with a 5xx, when a page overflows the phone viewport horizontally, when the
 * mobile drawer shows the wrong auth state (signed in but offering "sign in"),
 * or when a visitor without JavaScript is offered no way to sign in.
 *
 * Those three are the failures visitors actually hit on 2026-12-05: a Worker
 * exception that returned 500 on every route, and a drawer that disagreed with
 * the header about the session.
 *
 * Usage: node scripts/postdeploy-smoke.mjs [baseUrl]
 * Env:
 *   SMOKE_BASE_URL           base url (default: PRODUCTION_URL, then the worker url)
 *   SMOKE_TEST_EMAIL         signed-in checks run only when this and the password are set
 *   SMOKE_TEST_PASSWORD
 *   SMOKE_SUPABASE_URL       defaults to NEXT_PUBLIC_SUPABASE_URL
 *   SMOKE_SUPABASE_ANON_KEY  defaults to NEXT_PUBLIC_SUPABASE_ANON_KEY
 *   CHROME_BIN               defaults to google-chrome
 */
import { spawn } from "node:child_process";
import { decide, isRestriction } from "./ci/restriction-hold.mjs";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on
import { judgeOverflow } from "./lib/smoke-overflow.mjs";

const args = process.argv.slice(2);
const BASE = (
  args.find((arg) => arg.startsWith("http")) ??
  process.env.SMOKE_BASE_URL ??
  process.env.PRODUCTION_URL ??
  "https://zikrmediaofficial.dpdns.org"
).replace(/\/$/, "");

// No bypass header: this smoke drives the Worker's own hostname, where the edge guard's
// challenge ruleset is not applied. It used to send one from the CI bypass secret, which
// had no value in the repository, so the header was empty and every pass was the browser's.

// The smoke measures the deploy, not the branch. A green run against a commit that is not the one
// being served proves nothing about visitors: on 2026-12-18 a deploy run sat cancelled while its
// branch was green, and /api/health was the only thing that said which code the edge was running.
// GITHUB_SHA is the commit this run dispatched; a mismatch fails here rather than after minutes of
// browser work against the wrong build. Outside CI neither variable is set, and the served commit
// is reported rather than asserted.
const expectedCommit = process.env.SMOKE_EXPECTED_COMMIT ?? process.env.GITHUB_SHA ?? "";

// Declared here, above the first thing that can fail. They used to be declared eighty lines down,
// and on 2026-12-19 the health check below failed and the report of it crashed with
// "Cannot access 'failures' before initialization" - so the one line that says WHY the run was red
// was destroyed by the code that was supposed to print it.
const failures = [];
const notes = [];
// One attempt is not a measurement. This smoke runs seconds after the deploy, so a health check
// that fires before the new version has propagated fails on a deploy that is perfectly good - and
// on 2026-12-19 that is what happened: the site was serving b4d51ec5 while the smoke called it
// unhealthy, and the crash that followed destroyed the only line that would have said so.
// So the read is retried inside a deadline, and the three outcomes are named apart:
//   it served this run's commit          -> measured
//   it answered with another commit      -> wrong, after waiting the whole deadline
//   it never answered                    -> unreachable, after waiting the whole deadline
// "Not yet" is not "wrong", and only the deadline decides which one it was.
const HEALTH_WAIT_MS = Number(process.env.SMOKE_HEALTH_WAIT_MS ?? 60_000);
const HEALTH_ATTEMPT_TIMEOUT_MS = 10_000;
const HEALTH_PAUSE_MS = 5_000;

async function readServedCommit() {
  const started = Date.now();
  let attempts = 0;
  let served = "";
  let status = 0;
  let error = "";
  while (Date.now() - started <= HEALTH_WAIT_MS) {
    attempts += 1;
    try {
      const health = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(HEALTH_ATTEMPT_TIMEOUT_MS) });
      status = health.status;
      const body = await health.json().catch(() => null);
      served = typeof body?.commit === "string" ? body.commit : "";
      const matches =
        served && (!expectedCommit || served.startsWith(expectedCommit.slice(0, 12)) || expectedCommit.startsWith(served.slice(0, 12)));
      if (matches) return { ok: true, served, attempts, waitedMs: Date.now() - started };
    } catch (caught) {
      error = String(caught).slice(0, 120);
    }
    if (Date.now() - started + HEALTH_PAUSE_MS > HEALTH_WAIT_MS) break;
    await new Promise((resolve) => setTimeout(resolve, HEALTH_PAUSE_MS));
  }
  return { ok: false, served, status, error, attempts, waitedMs: Date.now() - started };
}

const health = await readServedCommit();
const waited = `${health.attempts} attempt(s) over ${Math.round(health.waitedMs / 1000)}s`;
if (health.ok) {
  ok(`serving ${health.served.slice(0, 12)}${expectedCommit ? " (this run's commit)" : " (no expected commit in the environment; measured as served)"}, after ${waited}`);
} else if (health.served) {
  fail(
    `the site serves ${health.served.slice(0, 12)} but this run is deploying ${expectedCommit.slice(0, 12)}: after ${waited} it still had not served this run's commit, so every check below would measure code nobody is running`,
  );
} else if (health.status) {
  fail(`/api/health answered ${health.status} and named no commit after ${waited}, so the smoke cannot say which code it measured`);
} else {
  fail(`/api/health did not answer after ${waited}: ${health.error || "no response"}`);
}

const PUBLIC_ROUTES = [
  "/",
  "/settings",
  "/mushaf/2",
  "/lessons",
  "/quran/2",
  "/hadith",
  "/about",
  "/en",
  "/en/mushaf/2",
  // A database-backed page, because the rest of this list is pages that need no row.
  // /kids/zikr-kids-07 used to sit here. It answered 200 with the app's error boundary for a day
  // on 2026-12-17 (DYNAMIC_SERVER_USAGE) and every check in this file passed: none of the routes
  // above reads a row, and a 200 from an error boundary is still a 200. On 2026-12-22 it answered
  // 404 and the file could not say whether that was right: the slug is not one of the 53 bundled
  // items and the hub does not list it, so a 404 on it proved nothing either way. A hardcoded slug
  // is a claim about content nobody reading this file can see. The hub is not: it publishes the
  // slugs it offers, and the check below asks for one of them.
  "/kids",
];

// An error boundary is not a page. It answers 200 with the app shell, so a status check calls
// it healthy; these are the strings the boundary itself renders.
const ERROR_BOUNDARY_SENTINELS = ["حدث خطأ ما", "Error ID:", "Something went wrong"];

const SIGNED_IN_ROUTES = [
  "/",
  "/profile",
  "/settings",
  "/favorites",
  "/wird",
  "/memorization",
];

const VIEWPORT = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
// Headless Chrome's own user agent is treated as a bot by the rule in front of the site, so a bare
// browser here would measure the challenge page. This is the string the project's curl reads
// already send, and the browser still carries the CI token above; it exists so the run sees the
// page a person sees. The pages are then asserted to be real ones (title, content, sign-in
// control), so a challenge that slipped through fails as a missing control rather than passing.
const SMOKE_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// A failure and a pass print the same prefix, so the log of a red run reads as a list of things
// that happened and the one thing that did not is indistinguishable from the rest. On 2026-12-18
// the failing line was in the log the whole time and still had to be found by reproducing the run
// by hand. So a failure says FAILED, and the collected list is printed again before the exit.
function fail(message) {
  failures.push(message);
  console.error(`smoke FAILED: ${message}`);
}

function ok(message) {
  console.log(`smoke: ${message}`);
}

// ---------------------------------------------------------------- signed out

// A fresh deployment warms its cache on the first requests, and a 5xx that
// clears on retry is a rollout blip rather than a broken route. Only a route
// that keeps failing is a failure.
//
// Any answer other than 200 is a failure. A 403 here is the edge challenge page,
// not the site: checking only for 5xx let a challenge page pass as a healthy
// deploy, which is exactly what happened on 2026-12-09 while the release looked
// green.
// /quran/{surah} is a deliberate redirect to the Mushaf page that starts the surah. The asset
// layer answers it from public/_redirects, before the Worker runs, because the retired surah
// reader paid a full SSR pass for every hit and the heavier ones failed with 1102. A sweep
// that demands 200 on every public route fails on a route the app redirects on purpose, so
// the redirect is asserted for what it is: a 307 to the exact target, then a 200 on the page
// the visitor lands on. 307 and not 308, because a browser keeps a permanent redirect longer
// than we keep this decision.
const EXPECTED_REDIRECTS = { "/quran/2": "/mushaf/2" };

for (const route of PUBLIC_ROUTES) {
  const expectedRedirect = EXPECTED_REDIRECTS[route];
  let lastStatus = 0;
  let lastBody = "";
  let lastLocation = "";
  let lastMitigation = "";
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(BASE + route, { redirect: "manual" });
      lastBody = await res.text();
      lastStatus = res.status;
      lastLocation = res.headers.get("location") ?? "";
      lastMitigation = res.headers.get("cf-mitigated") ?? "";
    } catch (error) {
      lastStatus = 0;
      if (attempt === 3) fail(`${route} did not answer: ${String(error).slice(0, 120)}`);
    }
    if (expectedRedirect ? lastStatus === 307 : lastStatus === 200) break;
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 4000));
  }
  if (expectedRedirect) {
    if (lastStatus !== 307) {
      fail(
        `${route} answered ${lastStatus || "nothing"} instead of the 307 to ${expectedRedirect} it must send a signed-out visitor`,
      );
      continue;
    }
    const landing = new URL(lastLocation || "/", BASE);
    if (landing.origin !== new URL(BASE).origin || landing.pathname !== expectedRedirect) {
      fail(`${route} redirected to ${lastLocation || "nothing"} instead of ${expectedRedirect}`);
      continue;
    }
    const landingRes = await fetch(landing.href, { redirect: "manual" });
    await landingRes.arrayBuffer();
    if (landingRes.status !== 200) {
      fail(`${route} redirects to ${expectedRedirect}, which answered ${landingRes.status} to a signed-out visitor`);
    } else {
      ok(`${route} redirects to ${expectedRedirect} and that page answers 200`);
    }
    continue;
  }
  if (lastStatus === 200) {
    const sentinel = ERROR_BOUNDARY_SENTINELS.find((text) => lastBody.includes(text));
    if (sentinel) {
      fail(`${route} answered 200 but rendered the app's error boundary ("${sentinel}") instead of the page`);
      continue;
    }
  }
  if (lastStatus !== 200) {
    const hint =
      lastStatus === 403 || lastStatus === 429
        ? " (403/429 is the edge guard challenging this runner, not a broken route: the smoke targets the Worker hostname because the public domain challenges a datacenter IP)"
        : "";
    const mitigation = lastMitigation ? ` (cf-mitigated: ${lastMitigation})` : "";
    fail(`${route} answered ${lastStatus || "nothing"}${mitigation} to a signed-out visitor on every retry${hint}`);
  }
}
ok(`signed-out sweep done over ${PUBLIC_ROUTES.length} routes`);

// ------------------------------------------------- a hub that serves, and items that do not

// The shape this measures: a page that answers 200 while the thing it points at does not. On
// 2026-12-22 /kids answered 200 (126 KB) and every kids content slug under it answered 404,
// because the Supabase project was restricted for exceeding its egress quota and the Arabic
// detail layout turned the failed read into notFound(). The deploy smoke's one database-backed
// route was a hardcoded slug, so the run had no way to notice that the hub was advertising pages
// it could not serve.
//
// So the check takes the slug from the page a visitor is shown, then asks for it. It fails on a
// status, on a body too small to be a page, and on the app's own "unavailable" card, because a
// 200 that renders a card instead of the item is the film-page defect of 2026-12-22 in a
// different route.
const HUB_SECTIONS = new Set([
  "games", "videos", "audio", "adventures", "achievements", "progress", "parent-dashboard", "puzzle",
]);
const KIDS_UNAVAILABLE_SENTINELS = [
  "النشاط غير متاح",
  "This activity is unavailable",
];
// A real kids detail page is the app shell plus the item; the not-found and unavailable answers
// are an order of magnitude smaller. This is a floor, not a budget.
const KIDS_DETAIL_MIN_BYTES = 40_000;

async function supabaseRestCause() {
  const url = process.env.SMOKE_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SMOKE_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return " (no Supabase credentials in this run, so the cause is not named here)";
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/kids_content?select=slug&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    const text = (await res.text()).replace(/\s+/g, " ").slice(0, 200);
    if (res.status >= 200 && res.status < 300) {
      return " (Supabase answered, so the row is missing rather than unreachable)";
    }
    return ` (Supabase REST answered ${res.status}: ${text})`;
  } catch (error) {
    return ` (Supabase REST did not answer: ${String(error).slice(0, 120)})`;
  }
}

const hubRes = await fetch(`${BASE}/kids`, { redirect: "manual" });
const hubBody = await hubRes.text();
const hubSlugs = [];
for (const match of hubBody.matchAll(/href="\/kids\/([a-z0-9][a-z0-9-]*)"/g)) {
  const slug = match[1];
  if (!HUB_SECTIONS.has(slug) && !hubSlugs.includes(slug)) hubSlugs.push(slug);
}

if (hubRes.status !== 200) {
  const hint =
    hubRes.status === 403 || hubRes.status === 429
      ? " (403/429 is the edge guard challenging this runner, not a broken hub: the smoke targets the Worker hostname because the public domain challenges a datacenter IP)"
      : "";
  fail(`/kids answered ${hubRes.status} to a signed-out visitor, so there is no hub to take an item from${hint}`);
} else if (hubSlugs.length === 0) {
  fail("/kids answered 200 and named no item under it, so the hub is serving without a catalogue");
} else {
  const slug = hubSlugs[0];
  const route = `/kids/${slug}`;
  let status = 0;
  let body = "";
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(BASE + route, { redirect: "manual" });
      body = await res.text();
      status = res.status;
    } catch (error) {
      status = 0;
      body = "";
      if (attempt === 3) fail(`${route} did not answer: ${String(error).slice(0, 120)}`);
    }
    if (status === 200) break;
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 4000));
  }
  const unavailable = KIDS_UNAVAILABLE_SENTINELS.find((text) => body.includes(text));
  if (status !== 200) {
    const hint =
      status === 403 || status === 429
        ? " (403/429 is the edge guard challenging this runner, not a broken route)"
        : "";
    fail(
      `${route} is the first item the hub offers and it answered ${status || "nothing"} to a signed-out visitor while /kids answered 200${hint}` +
        supabaseRestCause(),
    );
  } else if (body.length < KIDS_DETAIL_MIN_BYTES) {
    fail(
      `${route} answered 200 with ${body.length} bytes, too little to be the item: the hub offers ${hubSlugs.length} item(s) and this one is not being served` +
        supabaseRestCause(),
    );
  } else if (unavailable) {
    fail(
      `${route} answered 200 and rendered its unavailable card ("${unavailable}") instead of the item, so the hub offers a page the site cannot serve` +
        supabaseRestCause(),
    );
  } else {
    ok(`/kids offers ${hubSlugs.length} item(s) and the first, ${route}, answers 200 with the item`);
  }
}


// ---------------------------------------------------------------- session

const email = process.env.SMOKE_TEST_EMAIL;
const password = process.env.SMOKE_TEST_PASSWORD;
const supabaseUrl = process.env.SMOKE_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.SMOKE_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let cookie = null;
if (!email || !password || !supabaseUrl || !anonKey) {
  // Not a note. On 2026-12-16 this smoke reported "signed-in checks skipped" and then
  // "post-deploy smoke passed" on the same run, so a step named "signed out + signed in" had never
  // signed anyone in, and a 1102 on /auth/callback had no automated coverage at all. A check that
  // cannot run its signed-in half must not report the run as passed.
  const missing = [
    !email && "SMOKE_TEST_EMAIL",
    !password && "SMOKE_TEST_PASSWORD",
    !supabaseUrl && "SMOKE_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL",
    !anonKey && "SMOKE_SUPABASE_ANON_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY",
  ].filter(Boolean);
  fail(`signed-in checks cannot run: ${missing.join(", ")} not set. The step is named for a signed-in sweep, so an unset credential fails it rather than passing it.`);
} else {
  const tokenRes = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!tokenRes.ok) {
    // The restriction is not a smoke defect: on 22 December the password grant answered 402 and
    // this line failed a deploy whose pages were fine. Held, it says in capitals that the
    // signed-in half did not run and that this is not a pass; the signed-out sweep below still
    // runs, and on 7 January the same status fails the deploy again by itself.
    if (!isRestriction(`HTTP ${tokenRes.status}`)) {
      fail(`test-user sign-in failed with ${tokenRes.status}`);
    } else {
      const verdict = decide({
        label: "SIGNED-IN SMOKE UNMEASURED",
        reason: `The test-user sign-in answered ${tokenRes.status}, so the signed-in half of this smoke did not run. The signed-out sweep still ran.`,
        required: true,
        today: new Date().toISOString().slice(0, 10),
        holdUntil: (process.env.SMOKE_HOLD_UNTIL ?? "").trim(),
      });
      console.log(`${verdict.annotation}${verdict.message}`);
      if (verdict.exitCode !== 0) process.exit(1);
    }
  } else {
    const session = await tokenRes.json();
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
    const name = `sb-${projectRef}-auth-token`;
    const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64")}`;
    // Supabase chunks a cookie over 3180 characters into name.0, name.1, ...
    const chunks = value.match(/.{1,3180}/g) ?? [value];
    cookie = chunks.map((chunk, index) => ({
      name: chunks.length === 1 ? name : `${name}.${index}`,
      value: chunk,
    }));
    ok(`test-user session minted (${chunks.length} cookie part(s))`);
  }
}

// ---------------------------------------------------------------- browser

const chromeBin = process.env.CHROME_BIN ?? "google-chrome";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A runner occasionally fails to bring Chrome up at all ("devtools endpoint never
// appeared"), which says nothing about the deploy. Launch is retried on a fresh
// port before the smoke is allowed to fail the workflow.
let chrome = null;
let port = 0;

async function devtools() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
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

async function launchChrome() {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    port = 9400 + Math.floor(Math.random() * 400);
    chrome = spawn(
      chromeBin,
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
      await devtools();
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

try {
  await launchChrome();
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((res) => res.json());
  const page = targets.find((target) => target.type === "page");
  const cdp = await connect(page.webSocketDebuggerUrl);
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
  await cdp.send("Emulation.setUserAgentOverride", {
    userAgent: SMOKE_USER_AGENT,
    acceptLanguage: "ar,en;q=0.9",
  });

  // Where the screenshots go. A temp directory is right on a runner only while the job is alive:
  // on 2026-12-18 this smoke failed on the no-script drawer, wrote the one image that explained it
  // to /tmp, and the runner took it away. The failure could not be diagnosed from the run, only by
  // reproducing it by hand. So the directory is settable, and the workflow points it at a path it
  // uploads with `if: always()`.
  const shotDir = process.env.SMOKE_SHOT_DIR;
  if (shotDir) mkdirSync(shotDir, { recursive: true });
  const shots = shotDir ?? mkdtempSync(join(tmpdir(), "zikr-smoke-"));

  // The sign-in control has to be in the document the server sends, not behind hydration: the
  // served HTML holds no read of the session, so it must carry the answer that is right for most
  // visitors. Two halves, because neither alone proves it. The anchor must be in the served HTML
  // (a fetch, no script at all), and it must be painted inside the viewport on a script-disabled
  // load. Presence in the DOM is not enough: the closed drawer carries a second auth link laid out
  // off-canvas (x = -50 on /en), so a getClientRects().length check passes a control nobody can
  // see. This runs before the smoke's cookie is set, so it renders as a signed-out visitor.
  for (const { route, href } of [
    { route: "/", href: "/auth/login" },
    { route: "/en", href: "/en/auth/login" },
  ]) {
    // The same user agent the browser carries, for the same reason: without it the edge answers
    // this fetch with its challenge page, and a challenge page has no sign-in link. A refused read
    // is reported as a refused read, never as a page that lacks the control - the difference
    // between "the site is broken" and "this runner could not see the site" is the whole point.
    let html = "";
    let htmlStatus = 0;
    try {
      const res = await fetch(BASE + route, { headers: { "user-agent": SMOKE_USER_AGENT } });
      htmlStatus = res.status;
      html = await res.text();
    } catch (error) {
      html = "";
    }
    const servedSkeletons = (html.match(/animate-pulse/g) ?? []).length;
    if (htmlStatus !== 200) {
      fail(
        `${route} served HTML could not be read (status ${htmlStatus || "nothing"}): this check cannot say whether the sign-in link is there`,
      );
    } else if (!html.includes(`href="${href}`)) {
      fail(`${route} served HTML carries no ${href} link: a visitor without script is offered no way to sign in`);
    } else if (servedSkeletons > 0) {
      fail(`${route} served HTML carries ${servedSkeletons} loading skeleton(s): the page paints placeholders before script runs`);
    }

    await cdp.send("Emulation.setScriptExecutionDisabled", { value: true });
    await cdp.send("Page.navigate", { url: BASE + route });
    await sleep(4000);
    const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
    const shotPath = join(shots, `sign-in-390-no-script${route === "/" ? "" : "-en"}.png`);
    writeFileSync(shotPath, Buffer.from(shot.data, "base64"));
    await cdp.send("Emulation.setScriptExecutionDisabled", { value: false });
    // Read back after script is re-enabled, because reading the DOM is itself script; the
    // screenshot above is the evidence that does not depend on this read.
    const measured = await cdp.send("Runtime.evaluate", {
      returnByValue: true,
      expression: `(function(){
        var anchors = Array.prototype.slice.call(document.querySelectorAll('a[href*="auth/login"]'));
        var inView = anchors.filter(function(a){
          var rect = a.getBoundingClientRect();
          if (!rect.width || !rect.height) return false;
          var style = getComputedStyle(a);
          if (style.visibility === 'hidden' || style.display === 'none' || parseFloat(style.opacity) === 0) return false;
          return rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.top < window.innerHeight;
        });
        return {
          title: document.title,
          total: anchors.length,
          inView: inView.length,
          hrefs: inView.map(function(a){ return a.getAttribute('href'); }),
          skeletons: document.querySelectorAll('[class*="animate-pulse"]').length,
        };
      })()`,
    });
    const seen = measured.result.value;
    if (!seen || seen.inView < 1) {
      fail(
        `${route} shows no sign-in control inside the viewport with script disabled (title "${
          seen ? seen.title : "unknown"
        }", ${seen ? seen.total : 0} auth link(s) in the DOM, ${seen ? seen.skeletons : "?"} skeleton(s)); screenshot ${shotPath}`,
      );
    } else if (!seen.hrefs.some((value) => typeof value === "string" && value.startsWith(href))) {
      fail(`${route} sign-in control points at ${seen.hrefs.join(", ")} instead of ${href}; screenshot ${shotPath}`);
    } else if (seen.skeletons > 0) {
      fail(`${route} painted ${seen.skeletons} loading skeleton(s) with script disabled; screenshot ${shotPath}`);
    } else {
      ok(`${route} offers ${href} inside the viewport with script disabled: ${shotPath}`);
    }
  }

  if (cookie) {
    const host = new URL(BASE).hostname;
    for (const part of cookie) {
      await cdp.send("Network.setCookie", {
        name: part.name,
        value: part.value,
        domain: host,
        path: "/",
        secure: true,
        httpOnly: false,
        sameSite: "Lax",
      });
    }
  }

  const routes = cookie ? SIGNED_IN_ROUTES : ["/", "/settings"];

  for (const route of routes) {
    // CDP reports a redirect as requestWillBeSent carrying redirectResponse, and fires
    // responseReceived only for the final hop. Matching the response URL against the route asked
    // for therefore cannot match a route that redirects: /memorization 308s to /wird/memorization,
    // the only Document response carries the final URL, and on 2026-12-16 this check sat silent for
    // its full thirty seconds and reported "no document response within 30s" for a page that
    // answered 200 in 2.3s. Follow the chain, and always name where it landed.
    let documentStatus = 0;
    let documentUrl = "";
    const redirects = [];
    const stopListening = cdp.onEvent((message) => {
      const params = message.params;
      if (message.method === "Network.requestWillBeSent" && params?.redirectResponse) {
        redirects.push(`${params.redirectResponse.status} ${params.redirectResponse.url}`);
      }
      if (
        message.method === "Network.responseReceived" &&
        params?.type === "Document" &&
        params?.response?.url?.startsWith(BASE)
      ) {
        documentStatus = params.response.status;
        documentUrl = params.response.url;
      }
    });
    await cdp.send("Page.navigate", { url: BASE + route });
    for (let waited = 0; waited < 30000 && documentStatus === 0; waited += 250) await sleep(250);
    stopListening();
    await sleep(route === "/" ? 9000 : 5000);

    const landed = documentUrl ? documentUrl.slice(BASE.length) || "/" : "";
    if (documentStatus === 0) {
      // Still a failure. A chain that never resolves is not acceptable, and following redirects
      // must not turn "nothing arrived" into "anything arrived".
      fail(
        `${route} answered no document response within 30s in the browser${
          redirects.length ? ` (redirects seen: ${redirects.join(" -> ")})` : ""
        }`,
      );
    } else if (documentStatus !== 200) {
      fail(`${route} landed on ${landed} and answered ${documentStatus} in the browser`);
    } else if (landed.startsWith("/auth")) {
      // The one redirect outcome that is a real defect on a signed-in sweep: the session was not
      // accepted and the reader was bounced to sign-in.
      fail(`${route} landed on ${landed} at 200, which is the sign-in page: the signed-in session was not accepted`);
    } else if (landed !== route) {
      ok(`${route} redirected to ${landed} and that page answered 200`);
    }

    // A document that did not answer 200 is not the page — see scripts/lib/smoke-overflow.mjs.
    const measured = documentStatus === 200 ? await cdp.send("Runtime.evaluate", {
      returnByValue: true,
      expression: `(function(){
        var wide = [];
        var all = document.querySelectorAll('body *');
        for (var i = 0; i < all.length; i += 1) {
          var r = all[i].getBoundingClientRect();
          if (r.width > 0 && (r.right > ${VIEWPORT.width + 2} || r.left < -2)) {
            wide.push(all[i].tagName + '.' + String(all[i].className).slice(0, 40));
            if (wide.length >= 3) break;
          }
        }
        return {
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
          path: location.pathname,
          headerPresent: Boolean(document.querySelector('header')),
          buttonCount: document.querySelectorAll('button').length,
          wide: wide,
          header: (function(){
            var h = document.querySelector('header');
            var t = h ? h.innerText : '';
            return { signIn: /تسجيل الدخول|Sign in/.test(t), signOut: /تسجيل الخروج|Sign out/.test(t) };
          })(),
        };
      })()`,
    }) : { result: { value: null } };
    const value = measured.result.value;
    const overflow = judgeOverflow({
      status: documentStatus,
      scrollWidth: value ? value.sw : 0,
      clientWidth: value ? value.cw : 0,
      viewport: VIEWPORT.width,
    });
    if (overflow.note) console.log(`smoke: ${route} ${overflow.note}`);
    if (overflow.failure) {
      fail(`${route} ${overflow.failure}${value.wide.length ? `, widest: ${value.wide.join(" | ")}` : ""}`);
    }
    if (value && cookie && route === "/" && value.header.signIn) {
      fail(`the header offers "sign in" while the test user is signed in (${route})`);
    }
    // A session that did not hold lands on an auth page, whose header has no drawer trigger.
    // Without this the next assertion blames the header for a smoke-session problem.
    if (value && cookie && route === "/" && value.path.startsWith("/auth")) {
      fail(`the smoke's own session did not hold: the browser landed on ${value.path} instead of ${route}`);
    }
    if (value && cookie && route === "/") {
      // Click only once React has attached a handler to the button.
      //
      // This smoke clicked as soon as the button existed in the HTML, which is before hydration on a
      // cold load: the element is in the server-rendered markup, the onClick is not attached yet, and
      // a click on it does nothing. Measured on production 2026-12-18: a click immediately after
      // reload opens no dialog, the same click a few seconds later opens it. The drawer was fine; the
      // press was early, and the run failed after the site had already gone live.
      //
      // Waiting for the handler is not loosening the check - the assertion after it is unchanged, and
      // a button whose handler never appears now fails with its own sentence instead of looking like
      // a drawer that does not open.
      const hydrated = await (async () => {
        for (let attempt = 0; attempt < 40; attempt += 1) {
          const probe = await cdp.send("Runtime.evaluate", {
            returnByValue: true,
            expression: `(function(){
              var button = Array.from(document.querySelectorAll('button')).find(function(b){
                return b.getAttribute('aria-haspopup') === 'dialog';
              });
              if (!button) return { present: false, attached: false };
              var attached = Object.keys(button).some(function(key){ return key.indexOf('__reactProps$') === 0; });
              return { present: true, attached: attached };
            })()`,
          });
          const state = probe.result.value;
          if (state && state.attached) return { ok: true };
          await sleep(150);
        }
        return { ok: false };
      })();
      if (!hydrated.ok) {
        fail(
          "the mobile drawer trigger never got a click handler: the button is in the markup but React did not attach to it within six seconds, so no press could open the drawer",
        );
      }
      const opened = await cdp.send("Runtime.evaluate", {
        returnByValue: true,
        expression: `(function(){
          var button = Array.from(document.querySelectorAll('button')).find(function(b){
            return b.getAttribute('aria-haspopup') === 'dialog';
          });
          if (!button) return { opened: false };
          button.click();
          return { opened: true };
        })()`,
      });
      await sleep(1800);
      const drawer = await cdp.send("Runtime.evaluate", {
        returnByValue: true,
        expression: `(function(){
          // Scoped to the drawer by id. The [role="dialog"] selector answers with whichever dialog
          // is first
          // in the document, so a failure in this block could be reported against an element that
          // is not the drawer at all - and on 2026-12-18 the failure message could not be told
          // apart from that case.
          var dialog = document.getElementById('mobile-navigation-dialog');
          var text = dialog ? dialog.innerText : '';
          // The drawer is a <details> now, so its markup is always in the DOM, laid out off-canvas
          // while closed. Layout boxes therefore prove nothing - the closed drawer has them - so
          // the check is on where the panel actually sits: inside the viewport means open.
          var rect = dialog ? dialog.getBoundingClientRect() : null;
          var visible = !!rect && rect.right > 0 && rect.left < window.innerWidth && rect.width > 0;
          return {
            found: visible,
            signIn: /تسجيل الدخول|Sign in/.test(text),
            signOut: /تسجيل الخروج|Sign out/.test(text),
          };
        })()`,
      });
      const drawerValue = drawer.result.value;
      if (!opened.result.value.opened) {
        fail(
          `the mobile drawer trigger (aria-haspopup=dialog) was not found in the header (path ${value.path}, header ${value.headerPresent ? "present" : "absent"}, ${value.buttonCount} buttons)`,
        );
      } else if (!drawerValue.found) {
        fail("the mobile drawer did not open");
      } else {
        if (drawerValue.signIn) fail('the mobile drawer shows "تسجيل الدخول" for a signed-in visitor');
        if (!drawerValue.signOut) fail('the mobile drawer does not show "تسجيل الخروج" for a signed-in visitor');
      }
      const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
      const shotPath = join(shots, "drawer-390.png");
      writeFileSync(shotPath, Buffer.from(shot.data, "base64"));
      ok(`drawer screenshot: ${shotPath}`);

      // The drawer must open with NO SCRIPT AT ALL. That is the difference between a menu that works
      // on a cold phone load and one that is dead until hydration: a <details> opens on its own, and
      // everything above this line only proves the hydrated path.
      //
      // Script is disabled for one navigation through this same CDP session. The press has to be a
      // real input event, not a DOM .click(), because with script disabled nothing in the page can
      // run - so the summary is located and its coordinates are taken in the document that will be
      // pressed, then the mouse is dispatched at them.
      //
      // MEASURE IN THE DOCUMENT YOU PRESS. On 2026-12-18 this block took the summary's coordinates
      // from the hydrated page and pressed them into the script-disabled one. The two headers are
      // not the same width: the served header carries the sign-in link, and the hydrated one
      // replaces it with the account controls. The hamburger therefore sits at a different x in
      // each, the press landed beside it, `details.open` stayed false, and the deploy went red with
      // a message about a drawer that was never pressed. Nothing was wrong with the drawer.
      //
      // KNOWN TRADE-OFF, recorded here because this is where the next reader of this failure will
      // be. The header is part of the prerendered shell, so the server never knows the visitor and
      // the served document always carries the sign-in link - a signed-in reader without script
      // sees "sign in" where the hydrated page shows their account controls. Making the served
      // header honest means rendering it per request, which turns every page into a Worker
      // invocation against a free tier the site has already exceeded once. The sign-in link is the
      // right default for a static shell, and this check must not assume the hydrated layout.
      //
      // Reading geometry needs script, so execution is enabled for the read only. Enabling it does
      // not re-render the document that is already laid out and does not re-run the page's own
      // scripts; it is disabled again before the press, and the screenshot is still taken with
      // script off so the evidence does not depend on the read.
      const summaryAt = await (async () => {
        await cdp.send("Emulation.setScriptExecutionDisabled", { value: true });
        await cdp.send("Page.navigate", { url: `${BASE}/` });
        await sleep(2500);
        await cdp.send("Emulation.setScriptExecutionDisabled", { value: false });
        const box = await cdp.send("Runtime.evaluate", {
          returnByValue: true,
          expression: `(function(){
            var summary = document.querySelector('summary[aria-haspopup="dialog"]');
            if (!summary) return null;
            var rect = summary.getBoundingClientRect();
            var x = Math.round(rect.x + rect.width / 2);
            var y = Math.round(rect.y + rect.height / 2);
            var hit = document.elementFromPoint(x, y);
            // What the press will actually reach. A press that lands on something else is the
            // failure this measurement exists to catch, so it is named here rather than left to
            // look like a drawer that does not open.
            var reaches = !!hit && (hit === summary || summary.contains(hit) || (hit.closest && hit.closest('summary') === summary));
            return {
              x: x, y: y, reachesSummary: reaches,
              hitTag: hit ? hit.tagName : null,
              hitText: hit ? (hit.textContent || '').trim().slice(0, 40) : null,
              width: Math.round(rect.width), height: Math.round(rect.height),
            };
          })()`,
        });
        await cdp.send("Emulation.setScriptExecutionDisabled", { value: true });
        return box.result.value;
      })();
      if (!summaryAt) {
        fail("the mobile drawer has no summary[aria-haspopup=dialog] in the served document: the menu cannot open before hydration");
      } else if (!summaryAt.reachesSummary) {
        fail(
          `the menu summary is covered in the served document: a press at its centre (${summaryAt.x},${summaryAt.y}, ${summaryAt.width}x${summaryAt.height}) reaches <${String(summaryAt.hitTag).toLowerCase()}> "${summaryAt.hitText}" instead`,
        );
      } else {
        for (const type of ["mousePressed", "mouseReleased"]) {
          await cdp.send("Input.dispatchMouseEvent", {
            type,
            x: summaryAt.x,
            y: summaryAt.y,
            button: "left",
            clickCount: 1,
          });
        }
        await sleep(600);
        const noScriptShot = await cdp.send("Page.captureScreenshot", { format: "png" });
        const noScriptPath = join(shots, "drawer-390-no-script.png");
        writeFileSync(noScriptPath, Buffer.from(noScriptShot.data, "base64"));
        await cdp.send("Emulation.setScriptExecutionDisabled", { value: false });
        const noScriptState = await cdp.send("Runtime.evaluate", {
          returnByValue: true,
          expression: `(function(){
            var summary = document.querySelector('summary[aria-haspopup="dialog"]');
            var details = summary ? summary.closest('details') : document.querySelector('details');
            var dialog = document.getElementById('mobile-navigation-dialog');
            var rect = dialog ? dialog.getBoundingClientRect() : null;
            return {
              open: !!(details && details.open),
              // The closed drawer is laid out off-canvas, so boxes exist either way; inside the
              // viewport is what a person sees.
              visible: !!rect && rect.width > 0 && rect.right > 0 && rect.left < window.innerWidth,
              left: rect ? Math.round(rect.left) : null,
            };
          })()`,
        });
        const noScript = noScriptState.result.value;
        if (!noScript.open || !noScript.visible) {
          fail(
            `with script disabled the drawer did not open (details.open=${noScript.open}, drawer left=${noScript.left}, visible=${noScript.visible}); screenshot ${noScriptPath}`,
          );
        } else {
          ok(`drawer opens with script disabled: ${noScriptPath}`);
        }
      }
    }
  }
  ok(`browser sweep done over ${routes.length} routes at ${VIEWPORT.width}px`);
  cdp.close();
} catch (error) {
  fail(`browser sweep crashed: ${String(error).slice(0, 200)}`);
} finally {
  if (chrome) chrome.kill("SIGKILL");
}

for (const note of notes) console.log(`smoke note: ${note}`);

if (failures.length > 0) {
  console.error(`\npost-deploy smoke failed with ${failures.length} problem(s):`);
  for (const [index, failure] of failures.entries()) console.error(`  ${index + 1}. ${failure}`);
  process.exit(1);
}
console.log("\npost-deploy smoke passed: no 5xx, no horizontal overflow, drawer matches the session.");
