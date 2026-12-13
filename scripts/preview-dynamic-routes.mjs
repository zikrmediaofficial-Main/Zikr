#!/usr/bin/env node
/**
 * Read the build's own route table and print the Worker route patterns the static
 * preview needs.
 *
 * The preview project serves only what the build prerendered. Every other public
 * route is rendered per request by the Worker, and a path the Pages asset layer
 * does not have is answered with the homepage and a 200 — the page looks like it
 * worked and carries the wrong content. So the set of prefixes that must reach the
 * Worker is not something to keep by hand: it is whatever this build says is
 * dynamic, read from the route table `next build` prints.
 *
 * Usage: node scripts/preview-dynamic-routes.mjs <build-log> [--json]
 */
import { readFileSync } from "node:fs";

const logPath = process.argv[2];
if (!logPath) {
  console.error("usage: preview-dynamic-routes.mjs <build-log> [--json]");
  process.exit(2);
}

// `next build` prints one line per route: a marker, the path, and optional columns.
// ƒ = rendered on demand, ● = prerendered, ○ = static. Only ƒ needs the Worker.
const DYNAMIC = /^\s*[├└│─\s]*ƒ\s+(\/\S*)/u;

const text = readFileSync(logPath, "utf8")
  // eslint-disable-next-line no-control-regex
  .replace(/\u001b\[[0-9;]*m/g, "");

const routes = new Set();
for (const line of text.split("\n")) {
  const match = DYNAMIC.exec(line);
  if (!match) continue;
  const route = match[1];
  if (route.startsWith("/api/") || route === "/api") continue;
  if (route.startsWith("/admin") ) continue;
  routes.add(route);
}

// A Worker route pattern can only wildcard the tail, so each dynamic route collapses
// to the path before its first parameter segment.
const patterns = new Set();
for (const route of routes) {
  const paramAt = route.indexOf("[");
  const base = (paramAt >= 0 ? route.slice(0, paramAt) : route).replace(/\/+$/, "");
  if (!base) continue;
  patterns.add(`${base}*`);
}

const sorted = [...patterns].sort();
const payload = { dynamicRoutes: routes.size, patterns: sorted };
if (process.argv.includes("--json")) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
} else {
  process.stdout.write(`${sorted.join("\n")}\n`);
}
