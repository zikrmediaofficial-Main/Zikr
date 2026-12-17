#!/usr/bin/env node
/**
 * Purge the cached pages that a publish just changed.
 *
 * The Worker caches public content routes for 24 hours (worker.ts, CACHE_TTL_SECONDS). The
 * TTL is the only expiry, and the purge route at /api/internal/cache/purge is the only way
 * to retire one page early. Nothing called it, so an edited hadith or companion page was
 * invisible to readers for up to a day and no editor could tell.
 *
 * This is the caller. It takes what the publisher published, resolves each row to the public
 * routes that render it, and posts those exact paths to the Worker. Exact paths, not a
 * prefix: a publish changes one page and the rest of the cache stays valid.
 *
 * The route templates are not invented here. They come from scripts/static-pages.json, the
 * same file the freshness check uses, so a family added to the cache is added in one place.
 * The kids content table has no freshness rule yet and is mapped below with the reason.
 *
 * A purge that fails is not dropped: the paths go into the pending file, and the next run
 * purges them before it publishes anything. A red step alone waits for a person; a queued
 * failure fixes itself.
 *
 * Usage:
 *   PUBLISHED_ITEMS=/tmp/published-items.json \
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *   SITE_URL=https://zikrmediaofficial.dpdns.org CACHE_PURGE_SECRET=... \
 *   node scripts/ci/purge-published-pages.mjs
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const PENDING_FILE = process.env.PENDING_PURGE_FILE ?? "/tmp/pending-purge.json";
const ATTEMPTS = Number(process.env.PURGE_ATTEMPTS ?? "3");

/**
 * Table -> route templates and the column the template interpolates.
 *
 * Built from scripts/static-pages.json's freshness rules, because those rules already answer
 * "which public route renders this table" for every family the site publishes. A rule whose
 * route has no `{column}` placeholder has no per-row page and contributes nothing here.
 */
export function routesFromConfig(config) {
  const byTable = new Map();
  for (const rule of config.freshness ?? []) {
    const column = rule.groupBy ?? rule.key;
    if (!column || !String(rule.route ?? "").includes("{")) continue;
    const entry = byTable.get(rule.table) ?? { column, routes: [] };
    entry.routes.push(rule.route);
    byTable.set(rule.table, entry);
  }
  // The kids content pages are cached by the Worker (worker-cache-policy.ts) but have no
  // freshness rule: the nightly check compares a page against a row's text, and a kids story
  // renders through a client component, so there is no server-rendered text to compare. The
  // routes still have to be purged, so they are mapped here.
  byTable.set("kids_content", { column: "slug", routes: ["/kids/{slug}", "/en/kids/{slug}"] });
  return byTable;
}

/** Every public path a published row renders, with the route templates applied. */
export function pathsForRow(byTable, table, row) {
  const entry = byTable.get(table);
  if (!entry) return [];
  const value = row?.[entry.column];
  if (value === null || value === undefined || String(value).trim() === "") return [];
  return entry.routes.map((route) => route.replace(`{${entry.column}}`, encodeURIComponent(String(value))));
}

export function dedupe(paths) {
  return [...new Set(paths.filter((path) => typeof path === "string" && path.startsWith("/")))];
}

/**
 * POST the paths to the Worker, retrying before giving up.
 *
 * A site blip must not cost a stale page for a day, so three attempts with a short backoff
 * come before a failure. Every outcome is returned rather than thrown: the caller decides
 * what to queue and what to report.
 */
export async function purgePaths({ site, secret, paths, fetchImpl = fetch, attempts = ATTEMPTS, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const wanted = dedupe(paths);
  if (wanted.length === 0) return { ok: true, purged: 0, requested: 0, attempts: 0 };
  const url = `${site.replace(/\/$/, "")}/api/internal/cache/purge`;
  let lastError = "";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-zikr-cache-purge": secret },
        body: JSON.stringify({ paths: wanted }),
      });
      if (response.status === 200) {
        const body = await response.json().catch(() => ({}));
        return { ok: true, purged: Number(body.purged ?? 0), requested: wanted.length, attempts: attempt };
      }
      // 404 means the route is not configured - a missing CACHE_PURGE_SECRET on the Worker.
      // Retrying cannot fix that, and pretending it is a blip would queue the same failure
      // every run forever, so it is reported for what it is.
      if (response.status === 404) {
        return { ok: false, purged: 0, requested: wanted.length, attempts: attempt, error: "the purge route answered 404: CACHE_PURGE_SECRET is not set on the Worker, so nothing can ever be purged" };
      }
      lastError = `HTTP ${response.status} ${(await response.text().catch(() => "")).slice(0, 200)}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    if (attempt < attempts) await sleep(attempt * 2000);
  }
  return { ok: false, purged: 0, requested: wanted.length, attempts, error: lastError };
}

/**
 * Render each purged page once, after the purge.
 *
 * A purge removes the cached copy, so the next request renders - and a render costs 10.4 to
 * 28.0 ms of CPU against a 10 ms allowance, which is the 1102 a reader would otherwise meet.
 * A warm-up request can fail and be retried where a reader cannot, so the cold render is paid
 * here instead of by whoever opens the page first.
 *
 * A failed warm-up is not a failure of the publish: the page still serves, just slowly, and
 * the next request renders it. It is reported and never retried more than twice.
 */
export async function warmPaths({ site, paths, headers = {}, fetchImpl = fetch, attempts = 2, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const wanted = dedupe(paths);
  const warmed = [];
  const failed = [];
  for (const path of wanted) {
    let ok = false;
    for (let attempt = 1; attempt <= attempts && !ok; attempt += 1) {
      try {
        const response = await fetchImpl(`${site.replace(/\/$/, "")}${path}`, { headers });
        ok = response.status < 500;
      } catch {
        ok = false;
      }
      if (!ok && attempt < attempts) await sleep(1500);
    }
    (ok ? warmed : failed).push(path);
  }
  return { warmed: warmed.length, failed };
}

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

async function rowsFor(items, config) {
  const url = process.env.SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? "";
  const byTable = routesFromConfig(config);
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to resolve published rows to paths");
  const paths = [];
  for (const item of items) {
    const entry = byTable.get(item.table);
    if (!entry) continue;
    const response = await fetch(`${url}/rest/v1/${item.table}?id=eq.${encodeURIComponent(item.id)}&select=${entry.column}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!response.ok) throw new Error(`${item.table} ${item.id} -> HTTP ${response.status}`);
    const rows = await response.json();
    paths.push(...pathsForRow(byTable, item.table, rows?.[0]));
  }
  return dedupe(paths);
}

/** The job summary, so "published N, purged M" is visible without reading the log. */
async function summarise(line) {
  const target = process.env.GITHUB_STEP_SUMMARY;
  if (!target) return;
  try {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(target, `### Cache purge\n\n${line}\n`);
  } catch {
    // A summary that cannot be written is not a reason to fail a publish.
  }
}

async function main() {
  const site = process.env.SITE_URL ?? "";
  const secret = process.env.CACHE_PURGE_SECRET ?? "";
  // Loud, not silent: a purge that quietly does nothing is the defect this file exists for.
  if (!site) throw new Error("SITE_URL is required");
  if (!secret) throw new Error("CACHE_PURGE_SECRET is not set, so nothing can be purged; the cached pages would stay stale until the 24h TTL");

  const config = readJson(process.env.STATIC_PAGES_FILE ?? "scripts/static-pages.json", { freshness: [] });
  const pending = readJson(PENDING_FILE, []);
  const items = readJson(process.env.PUBLISHED_ITEMS ?? "/tmp/published-items.json", []);

  // Last run's failures go first: they are already stale, and a new publish must not bury
  // them behind itself.
  const carried = Array.isArray(pending) ? pending : [];
  const fresh = Array.isArray(items) ? items : [];
  const fromRows = fresh.length > 0 ? await rowsFor(fresh, config) : [];
  const paths = dedupe([...carried, ...fromRows]);

  if (paths.length === 0) {
    writeFileSync(PENDING_FILE, "[]\n");
    console.log("[purge] nothing published and nothing pending; nothing to purge");
    return;
  }

  const result = await purgePaths({ site, secret, paths });
  if (result.ok) {
    writeFileSync(PENDING_FILE, "[]\n");
    console.log(`[purge] purged ${result.purged} of ${result.requested} path(s) in ${result.attempts} attempt(s)`);
    // The purge is what makes the page fresh; the warm-up is what keeps the next reader off a
    // cold render. A warm-up that fails is reported and never fails the publish.
    const warm = await warmPaths({
      site,
      paths,
      headers: process.env.ZIKR_CI_SMOKE_TOKEN ? { "x-zikr-ci-smoke": process.env.ZIKR_CI_SMOKE_TOKEN } : {},
    });
    console.log(`[purge] warmed ${warm.warmed} of ${paths.length} page(s)${warm.failed.length > 0 ? `; did not warm: ${warm.failed.slice(0, 5).join(", ")}` : ""}`);
    await summarise(`Published ${fresh.length} item(s); purged ${result.purged} of ${result.requested} cached path(s), warmed ${warm.warmed}.`);
    return;
  }
  // Not purged: queue it for the next run, and fail this one so somebody sees it today.
  writeFileSync(PENDING_FILE, JSON.stringify(paths, null, 2) + "\n");
  console.error(`[purge] FAILED after ${result.attempts} attempt(s): ${result.error}`);
  console.error(`[purge] ${paths.length} path(s) queued in ${PENDING_FILE} for the next run`);
  await summarise(`Published ${fresh.length} item(s); purged 0 of ${result.requested} cached path(s) - ${paths.length} path(s) queued for the next run. Cause: ${result.error}`);
  process.exitCode = 1;
}

if (process.argv[1]?.endsWith("purge-published-pages.mjs")) {
  main().catch((error) => {
    console.error(`[purge] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
