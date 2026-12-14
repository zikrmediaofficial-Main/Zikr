#!/usr/bin/env node
/**
 * Fail a pull request when scripts/static-pages.json names a route the build did not prerender.
 *
 * Why this exists: on 2026-12-14 #550 added fifteen English footer paths to that list. Ten of
 * them prerender. Five - /en/faq, /en/contact, /en/spiritual-ai, /en/tawasheeh and
 * /en/prayer-times - are dynamic in the build, so there is no HTML to publish, and
 * publish-prerendered-html.mjs refused the list. That refusal was correct and it happened on
 * the deploy, after the merge, and it took down every deploy from that merge until someone
 * looked. The list is a static fact about the build: it can be known in CI, before anyone
 * merges.
 *
 * The ground truth is the build's own output. `next build` writes one HTML file per route that
 * was actually prerendered under .next/server/app; a dynamic route has none. So this reads that
 * directory rather than the source, and cannot be fooled by how a route is declared.
 *
 * Run after `pnpm build`. Exits 1 and names every listed route with no prerendered HTML.
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, sep } from "node:path";

const CONFIG = process.env.STATIC_PAGES_FILE ?? "scripts/static-pages.json";
const APP_DIR = process.env.NEXT_APP_DIR ?? join(".next", "server", "app");

/** Every prerendered HTML file in the build, as a route path. */
function prerenderedRoutes(dir, root = dir, found = new Set()) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      prerenderedRoutes(path, root, found);
      continue;
    }
    if (!entry.endsWith(".html")) continue;
    // Route groups - (ar), (en), (marketing) - are directories in the build and not in the URL.
    const parts = path
      .slice(root.length + 1)
      .split(sep)
      .filter((part) => part && !/^\(.*\)$/.test(part));
    const last = parts.pop();
    if (!last) continue;
    if (last === "index.html" || last === "page.html") {
      found.add("/" + parts.join("/"));
    } else {
      found.add("/" + [...parts, last.replace(/\.html$/, "")].join("/"));
    }
  }
  return found;
}

if (!existsSync(APP_DIR)) {
  console.error(
    `[static-pages] no build output at ${APP_DIR}. Run this after \`pnpm build\`, and set NEXT_APP_DIR if the build writes elsewhere.`,
  );
  process.exit(1);
}

if (!existsSync(CONFIG)) {
  console.error(`[static-pages] no list at ${CONFIG}; nothing to verify.`);
  process.exit(1);
}

const config = JSON.parse(readFileSync(CONFIG, "utf8"));
const pages = (config.pages ?? []).map((route) => String(route).trim()).filter(Boolean);
const prefixes = (config.prefixes ?? []).map((prefix) => String(prefix).trim()).filter(Boolean);

if (pages.length === 0 && prefixes.length === 0) {
  console.log("[static-pages] the list names no route; nothing to verify.");
  process.exit(0);
}

const built = prerenderedRoutes(APP_DIR);
const normalise = (route) => (route === "/" ? "/" : route.replace(/\/+$/, ""));

const missing = [];
for (const route of pages) {
  if (!built.has(normalise(route))) missing.push(route);
}

// A prefix claims that a family moves together. It has to have something to publish.
const emptyPrefixes = [];
for (const prefix of prefixes) {
  const normalised = normalise(prefix) + "/";
  if (![...built].some((route) => route.startsWith(normalised))) emptyPrefixes.push(prefix);
}

if (missing.length === 0 && emptyPrefixes.length === 0) {
  console.log(
    `[static-pages] every listed route has prerendered HTML: ${pages.length} page(s), ${prefixes.length} prefix(es), against ${built.size} prerendered route(s) in the build.`,
  );
  process.exit(0);
}

if (missing.length > 0) {
  console.error(
    `[static-pages] listed but not prerendered, so the deploy could not publish them: ${missing.join(", ")}`,
  );
  console.error(
    "[static-pages] A route here is frozen until the next deploy, so it must have prerendered HTML. Either the route becomes static, or it belongs in the excluded block of scripts/static-pages.json with the reason the build gives for it.",
  );
}
if (emptyPrefixes.length > 0) {
  console.error(
    `[static-pages] prefix names a family with no prerendered route: ${emptyPrefixes.join(", ")}`,
  );
}
process.exit(1);
