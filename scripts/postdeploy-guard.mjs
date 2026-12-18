#!/usr/bin/env node
/**
 * Post-deploy guard: warm the cache, then prove the site is actually up.
 *
 * A Cloudflare Worker on the free plan gets 10ms of CPU per request while the
 * app's own p50 is 16-19ms, so the minutes right after a deploy are the risky
 * ones: the cache is cold, every request reaches the Worker, and a burst lands
 * as Error 1102 ("Worker exceeded resource limits"). The guard therefore does
 * two things in order, on every deploy:
 *
 *   1. Warm: request the key routes and the newest content pages one after
 *      another with low concurrency, so the cache is populated by a gentle
 *      stream instead of by real visitors arriving at once.
 *   2. Check: re-request every route and fail loudly on any 5xx, naming 1102
 *      specifically when Cloudflare serves it. The workflow rolls back to the
 *      previous version when this exits non-zero.
 *
 * A response the edge answered with its own document - a 403 challenge, a 1020
 * block - is not the site and says nothing about the Worker, so it neither passes
 * this check nor fails it: the run ends inconclusive and nothing is rolled back.
 * Before that distinction existed this check called any status under 500 healthy,
 * which meant a challenge page passed it silently.
 *
 * Usage: node scripts/postdeploy-guard.mjs https://<site-host> [--warm-only]
 */
import { classify, partition, reportEdgeVerdict, titleOf } from "./lib/edge-verdict.mjs";
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

const base = (process.argv[2] || process.env.GUARD_BASE_URL || "https://zikrmediaofficial.dpdns.org").replace(/\/$/, "");
const warmOnly = process.argv.includes("--warm-only");

/** Routes every deploy must serve: the shell, the seven sections, the heavy readers. */
const KEY_ROUTES = [
  "/",
  "/en",
  "/quran",
  "/mushaf/2",
  "/en/mushaf/2",
  "/hadith",
  "/sections",
  "/topics",
  "/articles",
  "/lessons",
  "/kids",
  "/kids/games",
  "/videos",
  "/dua",
  "/prayer-times",
  "/adhkar",
  "/settings",
  "/about",
  "/search",
  "/favorites",
];

const CONTENT_SAMPLE = 4;
const CONCURRENCY = 4;
const WARM_ATTEMPTS = 3;
const CHECK_ATTEMPTS = 2;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(path) {
  const started = Date.now();
  try {
    const res = await fetch(base + path, {
      redirect: "follow",
      headers: { "user-agent": "zikr-postdeploy-guard", accept: "text/html" },
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.text();
    return {
      path,
      status: res.status,
      ms: Date.now() - started,
      cache: res.headers.get("x-nextjs-cache") ?? res.headers.get("cf-cache-status") ?? "",
      limited: res.status >= 500 && /1102|exceeded resource limits|worker exceeded/i.test(body),
      // The whole body, not only a 5xx one: the classifier has to be able to tell the edge's
      // document from ours, and a challenge arrives with a 200-shaped body of its own.
      mitigated: res.headers.get("cf-mitigated") ?? "",
      title: titleOf(body),
      body: body.slice(0, 4000),
    };
  } catch (error) {
    return { path, status: 0, ms: Date.now() - started, cache: "", limited: false, mitigated: "", title: "", body: "", error: String(error) };
  }
}

async function pool(paths, worker, concurrency) {
  const queue = [...paths];
  const results = [];
  const runners = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length) {
      const next = queue.shift();
      if (next === undefined) return;
      results.push(await worker(next));
    }
  });
  await Promise.all(runners);
  return results;
}

/** Newest content pages, so a deploy warms what people actually open from search. */
async function contentSample() {
  try {
    const res = await fetch(base + "/sitemap-content.xml", { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return [];
    const xml = await res.text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((m) => m[1])
      .map((url) => {
        try {
          return new URL(url).pathname;
        } catch {
          return null;
        }
      })
      .filter((path) => path && path !== "/" && !path.startsWith("/en/"));
    return [...new Set(urls)].slice(0, CONTENT_SAMPLE);
  } catch {
    return [];
  }
}

const routes = [...KEY_ROUTES, ...(await contentSample())];
const unique = [...new Set(routes)];

// ── 1. Warm ────────────────────────────────────────────────────────────────
const warmStart = Date.now();
await pool(unique, async (path) => {
  for (let attempt = 1; attempt <= WARM_ATTEMPTS; attempt += 1) {
    const result = await get(path);
    const verdict = classify(result);
    // A warmed route is one the site answered. A retry only helps a Worker that is still starting:
    // a challenge never reached the Worker, and repeating it spends the zone's rate limit on the
    // same refusal.
    if (verdict === "ok" || verdict === "redirected" || verdict === "challenge" || verdict === "throttled") {
      return result;
    }
    await sleep(750 * attempt);
  }
  return null;
}, CONCURRENCY);
const warmSeconds = ((Date.now() - warmStart) / 1000).toFixed(1);
console.log(`[guard] warmed ${unique.length} routes in ${warmSeconds}s`);

if (warmOnly) process.exit(0);

// ── 2. Check ───────────────────────────────────────────────────────────────
await sleep(2000);
const failures = [];
const checked = await pool(unique, async (path) => {
  let last = null;
  for (let attempt = 1; attempt <= CHECK_ATTEMPTS; attempt += 1) {
    last = await get(path);
    const verdict = classify(last);
    if (verdict === "ok" || verdict === "redirected" || verdict === "challenge" || verdict === "throttled") return last;
    await sleep(1500 * attempt);
  }
  return last;
}, CONCURRENCY);

const split = partition(checked);
for (const result of split.failed) failures.push(result);
const edgeNotes = split.challenged.map(
  (result) => `${result.path}: the edge answered ${result.status} "${result.title}" instead of the site (${result.verdict})`,
);

const slow = checked.filter((r) => r.ms > 2500).map((r) => `${r.path} ${r.ms}ms`);
const hits = checked.filter((r) => /HIT|STALE/i.test(r.cache)).length;

console.log(`[guard] checked ${checked.length} routes: ${split.answered.length} ok, ${failures.length} failing, ${edgeNotes.length} answered by the edge, ${hits} cache hits, ${slow.length} slower than 2.5s`);
if (slow.length) console.log(`[guard] slow: ${slow.join(", ")}`);

if (failures.length) {
  for (const failure of failures) {
    const label = failure.limited ? "Error 1102 (Worker exceeded resource limits)" : failure.status === 0 ? `no response (${failure.error})` : `HTTP ${failure.status}`;
    console.log(`[guard] FAIL ${failure.path}: ${label}`);
  }
  console.log("[guard] the deploy is not serving traffic cleanly; the workflow will roll back");
  process.exit(1);
}

const code = reportEdgeVerdict("[guard]", { problems: [], inconclusive: edgeNotes }, { rollback: true });
if (edgeNotes.length === 0) console.log("[guard] post-deploy health OK");
process.exit(code);
