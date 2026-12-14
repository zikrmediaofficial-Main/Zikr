#!/usr/bin/env node
/**
 * The pages the contrast sweep measures when it is capturing a whole-site reference.
 *
 * This used to come from the committed scripts/contrast-baseline.json: the capture read the page
 * list out of the file it was about to replace. That file is a snapshot, so the set could only
 * ever shrink to the pages that existed when it was written, and a route added afterwards was
 * invisible to the capture, and therefore invisible to the deploy net, for good.
 *
 * The list comes from public/manus-routes.json instead, which the build generates from the App
 * Router tree (scripts/generate-manus-routes.mjs) and which a route inventory gate already holds
 * to the real count. A new page is measured the first time it ships.
 *
 * What is left out, and why:
 *   /api/*        not pages
 *   /admin*       the panel has its own contrast baseline and its own gate
 *   [param], :param  a dynamic route has no single URL to measure
 *
 * Usage: node scripts/contrast-pages.mjs            # comma-separated, for SWEEP_PAGES
 *        node scripts/contrast-pages.mjs --json     # { pages, skipped }
 */
import { readFileSync } from "node:fs";

const json = process.argv.includes("--json");
const inventory = JSON.parse(readFileSync("public/manus-routes.json", "utf8"));
const routes = (inventory.routes ?? []).map((route) => route.path).filter(Boolean);

const skipped = { api: 0, admin: 0, dynamic: 0 };
const pages = [];
for (const path of routes) {
  if (path.startsWith("/api")) { skipped.api += 1; continue; }
  if (path === "/admin" || path.startsWith("/admin/")) { skipped.admin += 1; continue; }
  if (path.includes("[") || path.includes(":")) { skipped.dynamic += 1; continue; }
  pages.push(path);
}
pages.sort();

if (json) {
  process.stdout.write(JSON.stringify({ pages, skipped, total: routes.length }, null, 2) + "\n");
} else {
  process.stdout.write(pages.join(",") + "\n");
}
