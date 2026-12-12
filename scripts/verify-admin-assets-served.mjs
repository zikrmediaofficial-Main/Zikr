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

async function checkServed(rel) {
  const url = `${base.replace(/\/$/, "")}/_next/${rel}`;
  let status = 0;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      status = response.status;
      if (status === 200) return null;
    } catch {
      status = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  return `HTTP ${status}`;
}

const failures = [];
const concurrency = base ? 8 : 1;
let index = 0;

async function worker() {
  for (;;) {
    const at = index;
    index += 1;
    if (at >= files.length) return;
    const rel = files[at];
    const problem = merged ? checkMerged(rel) : await checkServed(rel);
    if (problem) failures.push(`${rel}: ${problem}`);
  }
}

await Promise.all(Array.from({ length: concurrency }, worker));

const where = merged ? `merged public asset set ${merged}` : `public Worker ${base}`;
console.log(`${files.length} admin client assets checked against ${where}`);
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
