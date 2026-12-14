#!/usr/bin/env node
/**
 * Every client asset the admin build emitted has to be served by the public Worker.
 *
 * zikr-admin answers only `/admin*` and `/api/admin*`, so every `/_next/static/*`
 * request an admin page makes is answered by the public `zikr` Worker and its asset
 * set. On 2026-12-11 that set was incomplete: the /admin document's webpack chunk map
 * named `static/chunks/app/(ar)/layout-77c0477164c81f74.js` and the public Worker
 * answered 404 for it, so the client threw ChunkLoadError and the panel rendered the
 * global error boundary. The check that existed then looked at the admin build's
 * stylesheets only, so it passed while the panel was broken: a document's <link> and
 * <script> tags list the framework chunks, and the route chunks that break the page
 * live in the chunk map the client fetches at runtime.
 *
 * So this checks the whole client asset set, not the tags and not the CSS alone.
 *
 * Two modes:
 *   build time  --merged <dir>  the merged public asset set (`.open-next/assets/_next`)
 *   post deploy --base <url>    the public Worker (`https://zikr.mediaofficial.workers.dev`)
 *
 * Usage:
 *   node scripts/verify-admin-assets-served.mjs --admin-dir "$RUNNER_TEMP/admin-next" --merged .open-next/assets/_next
 *   node scripts/verify-admin-assets-served.mjs --admin-dir "$RUNNER_TEMP/admin-next" --base https://zikr.mediaofficial.workers.dev
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

const adminDir = arg("admin-dir");
const merged = arg("merged");
const base = arg("base");

if (!adminDir || (!merged && !base)) {
  console.error("usage: --admin-dir DIR (--merged DIR | --base URL)");
  process.exit(2);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(relative(adminDir, path).replace(/\\/g, "/"));
  }
  return out;
}

const files = walk(adminDir).sort();

function checkMerged(rel) {
  const path = join(merged, rel);
  try {
    statSync(path);
  } catch {
    return "missing";
  }
  const a = readFileSync(join(adminDir, rel));
  const b = readFileSync(path);
  if (a.length !== b.length || !a.equals(b)) return "differs";
  return null;
}

// The edge answers a scripted client with 403 unless the request carries the CI header, and
// the free plan's rate limit (200 requests per 10 seconds per IP) cannot reference a header,
// so the header does not exempt this check from the limit. On 2026-12-12 this step held the
// deploy lane for seven minutes: eight concurrent fetches, three attempts each with a five
// second sleep, across the whole admin asset set, every attempt refused. Every run behind it
// queued, so no deploy finished and none of the proofs after this step ever ran.
//
// What it needed was not a longer wait. The header is already attached by ci-fetch-header.mjs;
// what was missing is pacing, a timeout on each request, no retry on a refusal that cannot
// change inside the minute, a ceiling on the whole check, and a message that names the edge
// when the edge is the one refusing.
const PACE_MS = 120; // gap between request starts: at most ~8 a second, under the 20 a second limit
const CONCURRENCY = 3;
const REQUEST_TIMEOUT_MS = 15000;
const TOTAL_BUDGET_MS = 240000;
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;

if (base && !process.env.ZIKR_CI_SMOKE_TOKEN) {
  console.error(
    "::error::ZIKR_CI_SMOKE_TOKEN is empty, so this check cannot send x-zikr-ci-smoke. The edge answers a scripted client with 403, so every asset would be reported missing and the failure would be about the token, not the deploy.",
  );
  process.exit(2);
}

const startedAt = Date.now();
let nextSlot = 0;
let refused = null;

function pace() {
  const now = Date.now();
  const slot = Math.max(now, nextSlot);
  nextSlot = slot + PACE_MS;
  return new Promise((resolve) => setTimeout(resolve, slot - now));
}

// A 403 (the bot rules) or a 429 (the rate limit) will not clear by asking again within the
// same minute, and a 404 is the answer this check exists to catch. Only a transport error or
// a 5xx is worth another attempt.
function retryable(status) {
  return status === 0 || status >= 500;
}

async function checkServed(rel) {
  const url = `${base.replace(/\/$/, "")}/_next/${rel}`;
  let status = 0;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    if (refused) return `HTTP ${status || "not requested"}: not asked, the edge refused an earlier asset`;
    if (Date.now() - startedAt > TOTAL_BUDGET_MS) {
      return `not checked: the ${Math.round(TOTAL_BUDGET_MS / 1000)}s budget ran out`;
    }
    await pace();
    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      status = response.status;
      await response.arrayBuffer().catch(() => {});
      if (status === 200) return null;
      if (status === 403 || status === 429) {
        if (!refused) {
          refused = { rel, status };
          console.error(
            `::error::the edge answered ${status} for ${url}. This check sends x-zikr-ci-smoke, so a refusal means the token does not match the custom ruleset's skip rule, or the per-IP rate limit is refusing this runner. Both are fixed outside the deploy, not by retrying.`,
          );
        }
        return `HTTP ${status}`;
      }
      if (!retryable(status)) return `HTTP ${status}`;
    } catch (error) {
      status = 0;
      if (error?.name === "TimeoutError") return `no response within ${REQUEST_TIMEOUT_MS / 1000}s`;
    }
    if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
  return `HTTP ${status || "no response"}`;
}

const failures = [];
const concurrency = base ? CONCURRENCY : 1;
let index = 0;
let checked = 0;

async function worker() {
  for (;;) {
    const at = index;
    index += 1;
    if (at >= files.length) return;
    const rel = files[at];
    const problem = merged ? checkMerged(rel) : await checkServed(rel);
    if (problem) failures.push(`${rel}: ${problem}`);
    checked += 1;
    if (base && checked % 50 === 0) {
      console.log(
        `${checked}/${files.length} asked, ${failures.length} failing, ${Math.round((Date.now() - startedAt) / 1000)}s elapsed`,
      );
    }
  }
}

await Promise.all(Array.from({ length: concurrency }, worker));

const where = merged ? `merged public asset set ${merged}` : `public Worker ${base}`;
const elapsed = Math.round((Date.now() - startedAt) / 1000);
console.log(`${files.length} admin client assets checked against ${where} in ${elapsed}s`);
if (failures.length === 0) {
  console.log("every one is present");
  process.exit(0);
}
for (const failure of failures.slice(0, 20)) console.error(`  ${failure}`);
if (failures.length > 20) console.error(`  ... and ${failures.length - 20} more`);
console.error(
  `::error::${failures.length} of ${files.length} admin client assets are not in ${where}; /admin will fail on ChunkLoadError or load unstyled`,
);
process.exit(1);
