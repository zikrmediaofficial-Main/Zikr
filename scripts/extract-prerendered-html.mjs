#!/usr/bin/env node
/**
 * Put the prerendered pages on the asset layer.
 *
 * The build already prerenders pages, but it stores them as incremental-cache
 * entries under `.open-next/cache/<buildId>/route-cache/APP_PAGE/.../$/<path>.cache`,
 * and the deploy copies those entries into the assets. Nothing is served from the
 * asset layer that way: the Worker has to read the cache entry and return the page,
 * which is a billed invocation for every page view.
 *
 * This writes the same HTML out at the path a browser asks for, so Cloudflare's
 * asset layer can answer it without invoking the Worker. Both shapes are written
 * (`<path>.html` and `<path>/index.html`) because the canonical URL has no trailing
 * slash and `html_handling` may map either one.
 *
 * Read-only with respect to the build: it never overwrites a file that already
 * exists in the assets directory, and it reports every page it could not write.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const ROOT = process.argv.includes("--root")
  ? process.argv[process.argv.indexOf("--root") + 1]
  : ".open-next";
const DRY_RUN = process.argv.includes("--dry-run");

const cacheRoot = join(ROOT, "cache");
const assetsRoot = join(ROOT, "assets");

function findPageEntries(dir) {
  const found = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...findPageEntries(full));
      continue;
    }
    if (!entry.name.endsWith(".cache")) continue;
    // .../route-cache/APP_PAGE/<hash>/$/<path>.cache
    const normalised = full.split("\\").join("/");
    if (!normalised.includes("/route-cache/APP_PAGE/")) continue;
    const marker = "/$/";
    const at = normalised.lastIndexOf(marker);
    if (at === -1) continue;
    const routePath = normalised.slice(at + marker.length, -".cache".length);
    found.push({ file: full, routePath });
  }
  return found;
}

function targetsFor(routePath) {
  const clean = routePath.replace(/^\/+/, "").replace(/\/+$/, "");
  if (!clean) return ["index.html"];
  return [`${clean}.html`, `${clean}/index.html`];
}

if (!existsSync(cacheRoot)) {
  console.error(`[prerender-assets] no cache directory at ${cacheRoot}; nothing to extract`);
  process.exit(1);
}

const entries = findPageEntries(cacheRoot);
const written = [];
const skipped = [];
const failed = [];

for (const entry of entries) {
  let html;
  try {
    const parsed = JSON.parse(readFileSync(entry.file, "utf8"));
    html = typeof parsed.html === "string" ? parsed.html : null;
  } catch (error) {
    failed.push({ routePath: entry.routePath, reason: `unreadable cache entry: ${error.message}` });
    continue;
  }
  if (!html || html.length < 200 || !html.includes("<html")) {
    failed.push({ routePath: entry.routePath, reason: "cache entry carries no html document" });
    continue;
  }
  for (const target of targetsFor(entry.routePath)) {
    const destination = join(assetsRoot, target);
    if (existsSync(destination)) {
      skipped.push(target);
      continue;
    }
    if (!DRY_RUN) {
      mkdirSync(dirname(destination), { recursive: true });
      writeFileSync(destination, html, "utf8");
    }
    written.push({ target, bytes: statSync(entry.file).size });
  }
}

const assetsBefore = existsSync(assetsRoot)
  ? Number(
      // Cheap count: the deploy already reports the total, this is only for the delta.
      (() => {
        let count = 0;
        const walk = (dir) => {
          for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else count += 1;
          }
        };
        walk(assetsRoot);
        return count;
      })(),
    )
  : 0;

console.log(
  JSON.stringify(
    {
      root: relative(process.cwd(), ROOT) || ".",
      dryRun: DRY_RUN,
      pageEntries: entries.length,
      filesWritten: written.length,
      filesSkippedBecausePresent: skipped.length,
      failed,
      assetsFilesBefore: assetsBefore,
      assetsFilesAfter: assetsBefore + written.length,
      written: written.map((item) => item.target).slice(0, 40),
    },
    null,
    2,
  ),
);

if (failed.length > 0) process.exitCode = 1;
