#!/usr/bin/env node
/**
 * Publish prerendered pages as static assets so the asset layer answers them before the
 * Worker is invoked.
 *
 * Measured on 2026-12-11: twenty distinct files in public/, requested once each with no
 * query string, produced no invocation bucket for that minute, while twenty page paths
 * requested the same way produced one of 149. A path that exists as an asset is answered
 * without the Worker, and on the free plan that request costs nothing.
 *
 * The HTML already exists in the build: OpenNext's static-assets incremental cache holds one
 * JSON entry per prerendered route, and every entry carries a complete document in `html`.
 * This writes that document to the asset directory at the route's own path, which is what
 * the asset layer serves for an extension-less request.
 *
 * Only the routes named in scripts/static-pages.json are published. A page served this way
 * is frozen until the next deploy, so a page whose content moves on its own must not be on
 * that list.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const CONFIG = process.env.STATIC_PAGES_FILE ?? "scripts/static-pages.json";
const ASSETS = process.env.STATIC_ASSETS_DIR ?? ".open-next/assets";
const CACHE_ROOT = process.env.PRERENDER_CACHE_DIR ?? ".open-next/cache";

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const config = existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, "utf8")) : {};
const requested = (() => {
  const fromArg = arg("routes");
  if (fromArg) return fromArg.split(",").map((route) => route.trim()).filter(Boolean);
  return (config.pages ?? []).map((route) => String(route).trim()).filter(Boolean);
})();
// A prefix publishes every prerendered route under it, which is how a family of detail pages
// moves at once without listing six hundred paths by hand.
const prefixes = (config.prefixes ?? []).map((prefix) => String(prefix).trim()).filter(Boolean);

if (requested.length === 0) {
  console.log("[static-pages] no routes listed; nothing published.");
  process.exit(0);
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else if (entry.endsWith(".cache")) out.push(path);
  }
  return out;
}

if (!existsSync(CACHE_ROOT)) {
  console.error(`[static-pages] no prerender cache at ${CACHE_ROOT}; run this after the build.`);
  process.exit(1);
}

// Route name -> entry file. The cache stores `$/<route>.cache`, with `index` for the root.
const entries = new Map();
for (const file of walk(CACHE_ROOT)) {
  const marker = file.lastIndexOf("/$/");
  if (marker === -1) continue;
  const route = file.slice(marker + 3).replace(/\.cache$/, "");
  entries.set(route, file);
}

const wanted = [...requested];
for (const prefix of prefixes) {
  const matches = [...entries.keys()].filter((route) => `/${route}`.startsWith(prefix));
  if (matches.length === 0) {
    console.error(`[static-pages] no prerendered route under ${prefix}`);
    process.exit(1);
  }
  for (const route of matches) wanted.push(`/${route}`);
}
const unique = [...new Set(wanted)];

let published = 0;
const missing = [];
for (const route of unique) {
  const key = route === "/" ? "index" : route.replace(/^\//, "");
  const file = entries.get(key);
  if (!file) {
    missing.push(route);
    continue;
  }
  const entry = JSON.parse(readFileSync(file, "utf8"));
  const html = entry.html;
  if (typeof html !== "string" || !html.startsWith("<!DOCTYPE html")) {
    missing.push(route);
    continue;
  }
  const target = join(ASSETS, key === "index" ? "index.html" : `${key}.html`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, html);
  published += 1;
  console.log(`[static-pages] ${route} -> ${target} (${(html.length / 1024).toFixed(1)} KB)`);
}

console.log(`[static-pages] published ${published} of ${unique.length}`);
if (missing.length) {
  console.error(`[static-pages] no prerendered html for: ${missing.join(", ")}`);
  process.exit(1);
}
