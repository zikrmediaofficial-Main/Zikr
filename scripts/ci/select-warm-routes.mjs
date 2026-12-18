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
 * Two safety rules, because a warm that silently warms nothing is worse than a slow one:
 *   - if the diff cannot be computed (unknown base, shallow clone), it falls back to every route
 *     and says so;
 *   - if the selection comes out empty, it falls back to every route and says so.
 *
 * Usage:
 *   node scripts/ci/select-warm-routes.mjs --manifest .next/prerender-manifest.json \
 *     --changed-files /tmp/changed-files.txt [--max-routes 400]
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

export function selectRoutes({ manifestRoutes, changedFiles, maxRoutes = 400 }) {
  const available = new Set(manifestRoutes.filter((route) => !SKIP.test(route)));
  const landing = LANDING_ROUTES.filter((route) => available.has(route));
  const changed = [];
  for (const file of changedFiles) {
    const route = routeForFile(file);
    if (route && available.has(route) && !changed.includes(route)) changed.push(route);
  }
  const routes = [...new Set([...landing, ...changed])];
  if (routes.length === 0) {
    // An empty selection still warms something, and still within the bound: the landing list first,
    // then the rest of the site in a stable order. A cap that only applies to the well-behaved path
    // is a cap that exists on paper - which is how 3701 routes reached a fifteen-minute step.
    const all = [...landing, ...[...available].filter((route) => !landing.includes(route)).sort()];
    return { routes: all.slice(0, maxRoutes), reason: all.length > maxRoutes ? "empty-selection-capped" : "empty-selection" };
  }
  if (routes.length > maxRoutes) {
    // Landing routes first, then the changed ones in order, so a cap never drops the front page.
    return { routes: routes.slice(0, maxRoutes), reason: "capped" };
  }
  return { routes, reason: "selected" };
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
    const ordered = [...landing, ...all.filter((route) => !landing.includes(route)).sort()];
    const chosen = ordered.slice(0, maxRoutes);
    console.error(
      `[warm] ${fallback}: ${ordered.length} routes known, warming ${chosen.length}` +
        (ordered.length > chosen.length ? " (capped)" : ""),
    );
    process.stdout.write(chosen.join("\n") + "\n");
    process.exit(0);
  }
  const { routes, reason } = selectRoutes({ manifestRoutes, changedFiles, maxRoutes });
  // stderr: stdout is the routes file the warm step writes and then reads back.
  console.error(
    `[warm] ${reason}: ${routes.length} of ${manifestRoutes.length} routes (${LANDING_ROUTES.length} landing + changed pages)`,
  );
  process.stdout.write(routes.join("\n") + "\n");
}
