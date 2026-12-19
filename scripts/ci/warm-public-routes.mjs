// Warm the public cache after a deploy.
//
// Measured on 2026-12-17: 44 of 243 public routes answered Cloudflare 1102, and every single 200
// carried `cf-cache-status: HIT` while every failure carried no cache header at all. The failing
// set is the set that has to render cold. So the immediate restoration is not a code change - it
// is to walk the public routes once after a deploy and leave a warm copy of each at the edge.
//
// This is a cover, not a cure. A cold render that exceeds the CPU limit every time will never
// warm, and those routes are reported as "never warmed" rather than hidden in a total. That list
// is the input to the second half of the fix.
//
// Usage:
//   node scripts/ci/warm-public-routes.mjs --base https://zikrmediaofficial.dpdns.org --routes-file routes.txt
//   node scripts/ci/warm-public-routes.mjs --base ... --from-app-dir      (build a list from the tree)
//
// Options: --concurrency (default 4), --attempts (default 3), --gap-ms (default 500),
//          --limit (cap the number of routes, for a dry run), --json <path>
import "../ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
}

const base = arg("base", process.env.WARM_BASE_URL);
const routesFile = arg("routes-file");
const jsonOut = arg("json");
const concurrency = Number(arg("concurrency", "4"));
const attempts = Number(arg("attempts", "3"));
const gapMs = Number(arg("gap-ms", "500"));
const limit = Number(arg("limit", "0"));

if (!base) {
  console.error("warm-public-routes: --base is required");
  process.exit(2);
}

// Admin and auth need a session: warming them signed-out proves nothing, and a 401 from the
// admin API would be counted as a failure it is not. Assets are not Worker requests.
const EXCLUDED = [/^\/admin(\/|$)/, /^\/api\/admin(\/|$)/, /^\/auth(\/|$)/, /^\/en\/admin(\/|$)/];

function fromAppDir() {
  const routes = new Set(["/"]);
  for (const [dir, prefix] of [["src/app/(ar)", ""], ["src/app/en", "/en"]]) {
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (["admin", "api", "auth"].includes(entry.name)) continue;
      routes.add(`${prefix}/${entry.name}`);
    }
  }
  return [...routes];
}

function routeList() {
  if (routesFile) {
    return readFileSync(routesFile, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }
  return fromAppDir();
}

// Warm means either cache answered: the zone cache (cf-cache-status: HIT) or the Worker's own
// Cache API (x-zikr-cache: hit). A page can be held by the Worker cache alone, and that page is
// exactly the one the purge emptied and this step exists to refill.
function isWarm(result) {
  return result.cache === "HIT" || result.workerCache === "hit";
}

async function probe(path) {
  const url = new URL(path, base);
  // A distinct query string per attempt would defeat the very cache we are trying to fill.
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: {
        "user-agent": "zikr-warm/1.0 (+post-deploy cache warm)",
        accept: "text/html,application/xml;q=0.9,*/*;q=0.8",
      },
      redirect: "manual",
    });
    const body = await res.text();
    return {
      status: res.status,
      cache: res.headers.get("cf-cache-status") ?? null,
      // The Worker's own cache answers with this header, and on a page the Worker cache holds
      // there is no cf-cache-status at all: the zone cache only sees the stored response. Warming
      // used to count cf-cache-status HIT alone, so a page the Worker had just cached was reported
      // as "uncacheable" - a false negative that would send someone looking for a CPU problem.
      workerCache: res.headers.get("x-zikr-cache") ?? null,
      ms: Date.now() - started,
      // Cloudflare's 1102 page is 17 bytes of "error code: 1102"; match the code, not the size.
      killed: res.status >= 500 && /1102/.test(body.slice(0, 200)),
    };
  } catch (error) {
    return { status: 0, cache: null, ms: Date.now() - started, killed: false, error: String(error) };
  }
}

const routes = routeList()
  .filter((path) => !EXCLUDED.some((pattern) => pattern.test(path)))
  .slice(0, limit > 0 ? limit : undefined);

const results = [];
let requests = 0;
let cursor = 0;

async function worker() {
  while (cursor < routes.length) {
    const path = routes[cursor++];
    let first = null;
    let last = null;
    let warmed = false;
    let tries = 0;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      tries = attempt;
      const result = await probe(path);
      requests += 1;
      if (first === null) first = result;
      last = result;
      if (result.status === 200 && isWarm(result)) {
        warmed = true;
        break;
      }
      if (attempt < attempts) await sleep(gapMs);
    }

    // Four outcomes, not two. A route that answers 200 but never hands back a cache header is
    // not dead and it is not warm: it renders on every request by design, and a warmer cannot
    // fix it. Reporting it as DEAD would send someone hunting a CPU kill that never happened.
    // And a route whose cache read FAILED is neither: it rendered because the cache could not be
    // asked, which is a different problem from one that is uncacheable by design - the two used
    // to arrive here as the same fact and were reported as the same thing.
    const outcome =
      last.status >= 500 || last.killed
        ? "dead"
        : last.status === 200 && isWarm(last)
          ? "warm"
          : last.status === 200 && last.workerCache === "error"
            ? "cache-error"
            : last.status === 200
              ? "uncacheable"
              : last.status >= 300 && last.status < 400
                ? "redirect"
                : "error";
    results.push({ path, first, last, tries, warmed, outcome });
  }
}

await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));

// ── Report ───────────────────────────────────────────────────────────────────
const deadBefore = results.filter((r) => r.first.status !== 200).length;
const deadAfter = results.filter((r) => r.outcome === "dead").length;
const warm = results.filter((r) => r.outcome === "warm");
const uncacheable = results.filter((r) => r.outcome === "uncacheable");
const neverWarmed = results.filter((r) => r.outcome === "dead");
const redirected = results.filter((r) => r.outcome === "redirect");
const cacheErrored = results.filter((r) => r.outcome === "cache-error");
const cacheState = (state) => results.filter((r) => (r.last?.workerCache ?? null) === state).length;
const noCacheHeader = results.length - cacheState("hit") - cacheState("miss") - cacheState("error");

const lines = [];
lines.push(`warm-public-routes: ${results.length} public routes, concurrency ${concurrency}, up to ${attempts} attempts each`);
lines.push(`requests issued: ${requests} (${(requests / Math.max(1, results.length)).toFixed(2)} per route)`);
lines.push(`before: ${results.length - deadBefore}/${results.length} answered 200 on the first request`);
lines.push(`after:  ${warm.length}/${results.length} answered 200 with a cache hit`);
lines.push(
  `        ${deadAfter} still dead (1102 or 5xx), ${uncacheable.length} answered 200 but never cache (renders every request by design), ${cacheErrored.length} answered 200 but the cache read failed, ${redirected.length} redirect`,
);
// The split, on the last request to each route. This is the number that says whether a 504 on the
// Worker's cache read is a hit being lost or a miss being counted wrong: before the Worker carried
// a third state in x-zikr-cache, both arrived here as "miss".
lines.push(
  `worker cache on the last request: ${cacheState("hit")} hit, ${cacheState("miss")} miss, ${cacheState("error")} error` +
    (noCacheHeader ? `, ${noCacheHeader} with no cache header (dead, redirect or by design)` : ""),
);
for (const row of results) {
  lines.push(
    `  ${row.outcome.toUpperCase().padEnd(11)} ${row.path}  first=${row.first.status}${row.first.cache ? `/${row.first.cache}` : ""}${row.first.workerCache ? ` w=${row.first.workerCache}` : ""} last=${row.last.status}${row.last.cache ? `/${row.last.cache}` : ""}${row.last.workerCache ? ` w=${row.last.workerCache}` : ""} tries=${row.tries}`,
  );
}
if (neverWarmed.length) {
  lines.push("");
  lines.push(`dead after ${attempts} attempts (${neverWarmed.length}) - these need a cheaper render, not a warmer:`);
  for (const row of neverWarmed) lines.push(`  ${row.path}  last=${row.last.status}${row.last.killed ? " (1102)" : ""}`);
}
if (uncacheable.length) {
  lines.push("");
  lines.push(`answered 200 but never a cache header (${uncacheable.length}) - not a CPU kill, and not something a warmer can fix:`);
  for (const row of uncacheable) lines.push(`  ${row.path}  last=${row.last.status}`);
}
if (cacheErrored.length) {
  lines.push("");
  lines.push(`answered 200 but the Worker cache read FAILED (${cacheErrored.length}) - these rendered because the cache could not be asked, not because they are uncacheable:`);
  for (const row of cacheErrored) lines.push(`  ${row.path}  last=${row.last.status} w=${row.last.workerCache}`);
}

const report = lines.join("\n");
console.log(report);
if (jsonOut) {
  writeFileSync(jsonOut, JSON.stringify({ generatedAt: new Date().toISOString(), base, concurrency, attempts, requests, results }, null, 2));
}
