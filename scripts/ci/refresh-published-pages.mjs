#!/usr/bin/env node
/**
 * Retire the cached pages a publish just changed, then render them once.
 *
 * The Worker caches public content routes for 24 hours and keys each entry on a version
 * token it reads from public.content_cache_version. Bumping that row retires every cached
 * page at once: each entry becomes unreachable and expires on its own, and the next request
 * for it renders. One row, not one per family - a family list would be a second mapping to
 * keep in step with the cache allowlist, and that is the kind of mapping that drifts.
 *
 * A bump retires the whole cache rather than the pages that changed. That is the price of
 * having no secret to distribute, and a publish is a few times an hour at most.
 *
 * Then the warm-up. A retired page's next request renders, and a render costs 10.4 to 28.0 ms
 * of CPU against a 10 ms allowance - which is the 1102 a reader would otherwise meet. A
 * warm-up request can fail and be retried where a reader cannot.
 *
 * Usage:
 *   PUBLISHED_ITEMS=/tmp/published-items.json SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...
 *   SITE_URL=https://zikrmediaofficial.dpdns.org node scripts/ci/refresh-published-pages.mjs
 *
 * CHECKING A PAGE BY HAND. The canonical host answers 403 to a fetch with no user-agent, and it
 * answers it for every path, published or not - so a bare `curl` on a video page returns 403 and
 * tells you nothing. Send a browser user-agent and expect 200 for a live page and 404 for one that is
 * not published; that pair is the check. Two people lost time to this on 2026-12-21, once concluding a
 * republished card was broken and once concluding a 403 was a missing film.
 */
import "../ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const VERSION_ROW = "public-pages";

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
  // The kids content pages are cached by the Worker but have no freshness rule: the nightly
  // check compares a page against a row's text, and a kids story renders through a client
  // component, so there is no server-rendered text to compare. The routes still have to be
  // warmed, so they are mapped here.
  byTable.set("kids_content", { column: "slug", routes: ["/kids/{slug}", "/en/kids/{slug}"] });
  // A published video has the same shape of problem and worse consequences: on 2026-12-17 a film
  // published with published = true and its youtube_id on the catalog row, the listing query
  // returned it at rank 1, and /videos kept serving the render from before it existed. The refresh
  // ran, the cache version was bumped, and it warmed 0 of 0 pages - because this map had no entry
  // for `videos`, so the one page that needed warming resolved to nothing. Silence, not an error:
  // every step reported success and the page was stale. The listing routes carry no placeholder and
  // are returned as they are; the item's own two pages interpolate the slug.
  byTable.set("videos", {
    column: "slug",
    routes: ["/videos", "/en/videos", "/videos/{slug}", "/en/videos/{slug}"],
  });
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
 * Bump the version row, which is what retires the cache.
 *
 * The new value is the clock in milliseconds: monotonic, no read-modify-write, and it can
 * never collide with an earlier bump. The row is written with the service role, so no
 * secret has to be handed to the publisher beyond the Supabase key it already has.
 */
export async function bumpCacheVersion({ supabaseUrl, serviceKey, now = Date.now(), fetchImpl = fetch, sqlRunner = null }) {
  // A publisher running on the database connection bumps the row over it. The REST PATCH below is
  // 402 for as long as the project is over its egress quota, and a bump that fails leaves the cache
  // on its old token - the row is the only thing that retires a page.
  if (sqlRunner) return String(await sqlRunner(now));
  if (!supabaseUrl || !serviceKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to bump the cache version");
  const response = await fetchImpl(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/content_cache_version?id=eq.${VERSION_ROW}`, {
    method: "PATCH",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({ version: now, updated_at: new Date(now).toISOString() }),
  });
  if (!response.ok) {
    throw new Error(`cache version bump answered HTTP ${response.status}: ${(await response.text().catch(() => "")).slice(0, 200)}`);
  }
  const rows = await response.json().catch(() => []);
  if (!Array.isArray(rows) || rows.length === 0) {
    // A PATCH that matched no row is not a bump. Saying so is the difference between a cache
    // that invalidates and a cache that looks like it does.
    throw new Error(`cache version bump matched no row in content_cache_version (id='${VERSION_ROW}')`);
  }
  return String(rows[0].version);
}

/**
 * The same bump as SQL, for the runs that reach the database directly.
 *
 * SUPABASE_DB_URL is the IPv4 pooler the daily resource workflow already runs psql against. The
 * value is the same monotonic clock, written by one statement, so a bump that matched no row still
 * throws rather than reporting a cache it did not retire.
 */
function databaseBumpRunner() {
  const url = (process.env.SUPABASE_DB_URL ?? "").trim();
  if (!url || (process.env.QUEUE_BACKEND ?? "").trim().toLowerCase() !== "postgres") return null;
  return async (now) => {
    const stamp = Number(now);
    if (!Number.isFinite(stamp)) throw new Error("cache version bump needs a numeric clock value");
    const sql =
      "update public.content_cache_version set version = " +
      Math.trunc(stamp) +
      ", updated_at = to_timestamp(" +
      Math.trunc(stamp) +
      " / 1000.0) where id = 'public-pages' returning version";
    const out = execFileSync("psql", [url, "-tAc", sql], { encoding: "utf8" }).trim();
    if (!out) throw new Error("cache version bump matched no row in content_cache_version (id='public-pages')");
    return out.split("\n")[0].trim();
  };
}

/**
 * The Worker's copy of the token.
 *
 * The Worker reads the version from D1, not from Supabase (src/lib/cache-version-d1.ts), so a bump
 * that lands only in the database retires nothing. Measured on 2026-12-22: D1 held 1797715901725
 * from 20 December while Supabase held 1797889666145 from 21 December - a day apart, and invisible,
 * because every publish since had bumped a token the Worker never reads.
 *
 * The same value goes to both, Supabase first, because the publisher owns that row and D1 is a
 * projection of it. A D1 write that fails is loud and does not fail the publish: the page is still
 * published, and the next bump or the 24h TTL retires it.
 */
export async function bumpD1CacheVersion(version, fetchImpl = fetch, env = process.env) {
  const token = (env.CLOUDFLARE_API_TOKEN ?? "").trim();
  const account = (env.CLOUDFLARE_ACCOUNT_ID ?? "").trim();
  // The queue database the Worker's CACHE_DB binding points at. Not a secret, and overridable.
  const database = (env.D1_CACHE_DATABASE_ID ?? "148404f8-686e-49b0-bdf1-f885377c1e41").trim();
  if (!token || !account) {
    console.error(
      "[refresh] CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID is not set, so the Worker's D1 copy of the cache version was NOT bumped: it keeps its old token and pages retire on the TTL instead",
    );
    return null;
  }
  const stamp = Number(version);
  if (!Number.isFinite(stamp)) {
    console.error(`[refresh] refusing to write a non-numeric cache version (${String(version)}) to D1`);
    return null;
  }
  const sql =
    "update content_cache_version set version = " +
    Math.trunc(stamp) +
    ", updated_at = '" +
    new Date(stamp).toISOString() +
    "' where id = 'public-pages'";
  const response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${database}/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sql }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.success) {
    const detail = body?.errors?.[0]?.message ?? `HTTP ${response.status}`;
    console.error(`[refresh] the D1 copy of the cache version was NOT bumped (${detail}); the Worker keeps its old token and pages retire on the TTL instead`);
    return null;
  }
  const changes = Number(body?.result?.[0]?.meta?.changes ?? 0);
  if (!(changes > 0)) {
    console.error("[refresh] the D1 cache version bump matched no row in content_cache_version (id='public-pages'); the Worker keeps its old token");
    return null;
  }
  return String(stamp);
}

/**
 * Render each changed page once, after the bump.
 *
 * A page that will not warm is reported by path and does not fail the publish: the page
 * still serves, just slowly, and the next request renders it.
 */
export async function warmPaths({ site, paths, headers = {}, fetchImpl = fetch, attempts = 2, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const wanted = dedupe(paths);
  const failed = [];
  const challenged = [];
  let warmed = 0;
  for (const path of wanted) {
    let ok = false;
    let lastStatus = 0;
    for (let attempt = 1; attempt <= attempts && !ok; attempt += 1) {
      try {
        const response = await fetchImpl(`${site.replace(/\/$/, "")}${path}`, { headers });
        lastStatus = response.status;
        // A 403 is not a warm. The zone's bot rules answer a scripted client with a challenge, and
        // nothing renders for a reader; counting it was how this reported "warmed 4 of 4" while
        // every page stayed cold. It is kept separate from a failed render because the fix is a
        // header, not a cheaper page.
        ok = response.status < 400;
      } catch {
        ok = false;
      }
      if (!ok && attempt < attempts) await sleep(1500);
    }
    if (ok) warmed += 1;
    else if (lastStatus === 403) challenged.push(path);
    else failed.push(path);
  }
  return { warmed, failed, challenged };
}

async function summarise(line) {
  const target = process.env.GITHUB_STEP_SUMMARY;
  if (!target) return;
  try {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(target, `### Published pages\n\n${line}\n`);
  } catch {
    // A summary that cannot be written is not a reason to fail a publish.
  }
}

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

async function main() {
  const supabaseUrl = process.env.SUPABASE_URL ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? "";
  const site = process.env.SITE_URL ?? "";
  if (!site) throw new Error("SITE_URL is required to warm the pages it changed");

  // An absent input is not "nothing published". They printed the same sentence, and on 2026-12-22
  // that sentence covered two days of films: the social worker published rows the cache step never
  // heard about, so it said "nothing published" every run and D1's cache version stayed at 20
  // December while Supabase's moved. A step that cannot see its input must not report the same thing
  // as a step that saw no work. This fails the step; continue-on-error on the step keeps it from
  // rolling back a publish that already happened.
  const itemsPath = process.env.PUBLISHED_ITEMS ?? "/tmp/published-items.json";
  if (!existsSync(itemsPath)) {
    throw new Error(
      "cannot tell what published: PUBLISHED_ITEMS=" + itemsPath + " does not exist. "
      + "An absent input is not an empty publish, so the cache was NOT bumped. If this workflow "
      + "publishes without writing that file, the bump it owes is missing, not unnecessary.",
    );
  }
  const items = readJson(itemsPath, []);
  const published = Array.isArray(items) ? items : [];
  if (published.length === 0) {
    console.log("[refresh] nothing published; cache left alone");
    await summarise("Published 0 items; cache not bumped.");
    return;
  }

  const config = readJson(process.env.STATIC_PAGES_FILE ?? "scripts/static-pages.json", { freshness: [] });
  const byTable = routesFromConfig(config);
  const paths = [];
  for (const item of published) {
    const entry = byTable.get(item.table);
    if (!entry) continue;
    const response = await fetch(`${supabaseUrl}/rest/v1/${item.table}?id=eq.${encodeURIComponent(item.id)}&select=${entry.column}`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    if (!response.ok) {
      console.error(`[refresh] ${item.table} ${item.id} -> HTTP ${response.status}; its page will be warmed on the next publish`);
      continue;
    }
    const rows = await response.json();
    paths.push(...pathsForRow(byTable, item.table, rows?.[0]));
  }

  const version = await bumpCacheVersion({ supabaseUrl, serviceKey, sqlRunner: databaseBumpRunner() });
  console.log(`[refresh] cache version bumped to ${version}; every cached page re-renders on its next request`);
  const workerVersion = await bumpD1CacheVersion(version);
  console.log(
    workerVersion
      ? `[refresh] D1 cache version bumped to ${workerVersion}; the Worker's own key changes, so the pages actually retire`
      : "[refresh] the Worker's D1 copy of the cache version is unchanged; pages will retire on the 24h TTL or the purge instead",
  );

  const warm = await warmPaths({
    site,
    paths,
    headers: process.env.ZIKR_CI_SMOKE_TOKEN ? { "x-zikr-ci-smoke": process.env.ZIKR_CI_SMOKE_TOKEN } : {},
  });
  console.log(
    `[refresh] warmed ${warm.warmed} of ${paths.length} changed page(s)` +
      (warm.challenged.length ? `; ${warm.challenged.length} answered 403 - the CI header was not accepted, so those pages are cold` : "") +
      (warm.failed.length ? `; did not warm: ${warm.failed.slice(0, 5).join(", ")}` : ""),
  );
  await summarise(
    `Published ${published.length} item(s); cache version bumped to ${version}` +
      (workerVersion ? " and mirrored to D1" : " (D1 NOT bumped)") +
      `; warmed ${warm.warmed} of ${paths.length} changed page(s).` +
      (warm.challenged.length ? ` ${warm.challenged.length} answered 403 and were not warmed.` : ""),
  );
}

if (process.argv[1]?.endsWith("refresh-published-pages.mjs")) {
  main().catch((error) => {
    console.error(`[refresh] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
