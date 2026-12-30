#!/usr/bin/env node
/**
 * Which routes a deploy warms.
 *
 * The warm used to walk every route in the prerender manifest - 1701 of them - on every deploy. On
 * 18 December the hourly 504 count peaked at 2,764 in the 06:00Z hour and 2,369 in the 07:00Z hour
 * against a baseline of one to six hundred, on exactly the hours when a deploy's warm and five
 * preview sweeps were running. Our own warming was making the site time out for readers.
 *
 * The warm exists so the first visitor after a deploy is fast. The first visitor lands on a handful
 * of pages, not on page 1,700 of a sitemap. So a deploy warms:
 *
 *   1. the routes whose source files changed in this deploy, intersected with the routes the build
 *      actually prerendered - a changed file that maps to no route warms nothing;
 *   2. plus a fixed landing list, which is where a shared link actually lands.
 *
 * Nothing else. A route that changed nothing has the same cached bytes it had before the deploy.
 *
 * Third input, added after the purge was measured: the Worker's own cache allowlist. The deploy
 * purges the whole zone, so the cache the Worker reads is empty and the site refills it from
 * reader traffic. On 2026-12-19 between 07:45Z and 08:18Z, the thirty-three minutes after a purge,
 * 174 edge cache requests answered 504 - all of them `requestSource: edgeWorkerCacheAPI` cache
 * misses, none of them a reader's request. Warming the allowlist is what fills that cache before a
 * reader arrives. The list comes from scripts/ci/warm-cache-paths.ts, already ordered hubs first,
 * and is merged after the landing and changed routes so a cap can never drop either.
 *
 * Two safety rules, because a warm that silently warms nothing is worse than a slow one:
 *   - if the diff cannot be computed (unknown base, shallow clone), it falls back to every route
 *     and says so;
 *   - if the selection comes out empty, it falls back to every route and says so.
 *
 * Usage:
 *   node scripts/ci/select-warm-routes.mjs --manifest .next/prerender-manifest.json \
 *     --changed-files /tmp/changed-files.txt [--cacheable-file /tmp/cacheable-routes.txt] \
 *     [--max-routes 400]
 */
import { readFileSync } from "node:fs";

/** Where a shared link lands, and where a reader who is not following a specific page arrives. */
export const LANDING_ROUTES = [
  "/",
  "/videos",
  "/quran",
  "/hadith",
  "/kids",
  "/prayer-times",
  "/search",
];

/**
 * Route handlers the warm must touch even though they are not pages.
 *
 * The selector's input is the build's prerender manifest, so a route handler is invisible to it, and
 * /api/search is the one handler whose first request after a deploy costs the most. The Worker has no
 * filesystem: the Quran corpus is fetched through the ASSETS binding and memoised only after a
 * successful load, so a cold isolate that fails that load answers with an empty array. The deploy's
 * own search assertion is the first search request of every new deployment by construction, which
 * made it the coldest search in the system - the shape of the 16b2945e failure at 05:37Z, three
 * attempts five seconds apart, all inside the sixty-second cache window, all on one isolate.
 *
 * One request here loads and memoises the corpus before that assertion runs. It carries a query for
 * an ordinary reader's word so the warm walks the same branch the assertion does, and it is warmed
 * first so a route cap can never spend the budget before reaching it.
 */
export const API_WARM_ROUTES = ["/api/search?q=%D8%A7%D9%84%D8%B5%D8%A8%D8%B1&locale=ar"];

const SKIP = /^\/(admin|api|auth|en\/admin)(\/|$)/;

function arg(name, fallback = "") {
  const index = process.argv.indexOf("--" + name);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

/** A source file's route, when it has one. Only the app router's own files become pages. */
export function routeForFile(file) {
  const match = /^src\/app\/(\([^)]*\)\/)?(.*)\/page\.(tsx|ts|jsx|js|mdx)$/.exec(file);
  if (!match) return null;
  const rest = match[2].replace(/\/?$/, "");
  if (!rest) return "/";
  // Route groups are not part of the URL; dynamic segments are warmed by their literal prefix only
  // when a static sibling exists, so a dynamic page is left to its own first visit.
  const path = "/" + rest;
  if (path.includes("[")) return null;
  return path;
}

export function selectRoutes({ manifestRoutes, changedFiles, maxRoutes = 400, cacheableRoutes = [] }) {
  const available = new Set(manifestRoutes.filter((route) => !SKIP.test(route)));
  const landing = LANDING_ROUTES.filter((route) => available.has(route));
  const changed = [];
  for (const file of changedFiles) {
    const route = routeForFile(file);
    if (route && available.has(route) && !changed.includes(route)) changed.push(route);
  }
  // Already ordered hubs first by warm-cache-paths.ts. Only routes the build actually prerendered
  // are warmed: a path the manifest does not know is a 404 with a warm copy of nothing.
  const cacheable = cacheableRoutes.filter((route) => available.has(route) && !SKIP.test(route));
  // The declared route handler is not a page and is not in the manifest, so it is added by name and
  // always first: the cap counts it, and nothing else can displace it.
  const api = [...API_WARM_ROUTES];
  const pages = [...new Set([...landing, ...changed, ...cacheable])];
  if (pages.length === 0) {
    // An empty selection still warms something, and still within the bound: the landing list first,
    // then the rest of the site in a stable order. A cap that only applies to the well-behaved path
    // is a cap that exists on paper - which is how 3701 routes reached a fifteen-minute step.
    const all = [...landing, ...[...available].filter((route) => !landing.includes(route)).sort()];
    const routes = [...api, ...all].slice(0, maxRoutes);
    return { routes, reason: all.length + api.length > maxRoutes ? "empty-selection-capped" : "empty-selection" };
  }
  if (pages.length + api.length > maxRoutes) {
    // Landing routes first, then the changed ones, then the allowlist in its own order, so a cap
    // never drops the front page and never reaches the detail pages before the hubs.
    const capped = [...api, ...pages].slice(0, maxRoutes);
    return {
      routes: capped,
      reason: "capped",
      cacheableWarmed: capped.filter((route) => cacheable.includes(route)).length,
      cacheableKnown: cacheable.length,
    };
  }
  return { routes: [...api, ...pages], reason: "selected", cacheableWarmed: cacheable.length, cacheableKnown: cacheable.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const manifestPath = arg("manifest", ".next/prerender-manifest.json");
  const changedPath = arg("changed-files");
  const maxRoutes = Number(arg("max-routes", "400")) || 400;
  let manifestRoutes = [];
  try {
    manifestRoutes = Object.keys(JSON.parse(readFileSync(manifestPath, "utf8")).routes ?? {});
  } catch {
    console.error(`[warm] no prerender manifest at ${manifestPath}; warming nothing and saying so`);
    process.exit(0);
  }
  const cacheableFile = arg("cacheable-file");
  let cacheableRoutes = [];
  if (cacheableFile) {
    try {
      cacheableRoutes = readFileSync(cacheableFile, "utf8").split("\n").map((line) => line.trim()).filter(Boolean);
    } catch {
      console.error(`[warm] no cacheable list at ${cacheableFile}; warming landing and changed routes only`);
    }
  }
  let changedFiles = [];
  let fallback = "";
  try {
    changedFiles = readFileSync(changedPath, "utf8").split("\n").map((line) => line.trim()).filter(Boolean);
  } catch {
    fallback = "no-changed-files";
  }
  if (fallback) {
    // The cap holds here too: an unknown base warms the landing list plus the first maxRoutes, and
    // says so, rather than spending a fifteen-minute budget on a whole sitemap.
    const all = manifestRoutes.filter((route) => !SKIP.test(route));
    const landing = LANDING_ROUTES.filter((route) => all.includes(route));
    const ordered = [...API_WARM_ROUTES, ...landing, ...all.filter((route) => !landing.includes(route)).sort()];
    // The allowlist is ordered hubs first, so the fallback still spends its budget on the pages
    // that are read most, then on the detail pages in the policy's own order.
    const ranked = [...new Set([...API_WARM_ROUTES, ...landing, ...cacheableRoutes.filter((route) => all.includes(route)), ...ordered])];
    const chosen = ranked.slice(0, maxRoutes);
    console.error(
      `[warm] ${fallback}: ${ordered.length} routes known, ${cacheableRoutes.length} cacheable, warming ${chosen.length}` +
        (ranked.length > chosen.length ? " (capped)" : ""),
    );
    process.stdout.write(chosen.join("\n") + "\n");
    process.exit(0);
  }
  const { routes, reason, cacheableWarmed = 0, cacheableKnown = 0 } = selectRoutes({
    manifestRoutes,
    changedFiles,
    maxRoutes,
    cacheableRoutes,
  });
  // stderr: stdout is the routes file the warm step writes and then reads back.
  console.error(
    `[warm] ${reason}: ${routes.length} of ${manifestRoutes.length} routes ` +
      `(${LANDING_ROUTES.length} landing + changed pages + ${cacheableWarmed} of ${cacheableKnown} cacheable)`,
  );
  process.stdout.write(routes.join("\n") + "\n");
}
