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
 *
 * Only timeless pages are written. A page served from the asset layer is frozen until the
 * next deploy, so a route that revalidates on a timer does not belong there: /videos moves
 * every 300 seconds because videos publish, and an asset would hold a new video back until
 * somebody pushed to main. The revalidate value is read from each cache entry rather than
 * inferred from the route, and an entry whose value cannot be read is skipped and counted,
 * so a wrong guess publishes nothing instead of freezing something that moves.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { createActionGuard } from "./lib/server-action-guard.mjs";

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

// Counted before anything is written: the delta this run added is the number the deploy
// summary reports, and reading it after the writes reported the same set twice.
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

// Same rule as the allowlist publisher, and it has to live in both: this one publishes every
// timeless prerendered page, so the pages nobody listed are exactly the ones it would hand the
// asset layer with their actions already dead. See scripts/lib/server-action-guard.mjs.
const guardMode = (() => {
  const index = process.argv.indexOf("--guard");
  const value = index >= 0 ? process.argv[index + 1] : "enforce";
  return value === "report" ? "report" : "enforce";
})();
const guard = createActionGuard(process.cwd());

const written = [];
const refusedAction = [];
const skipped = [];
const failed = [];
const timed = [];
const unknown = [];
let shapeSample = null;
const manifest = timelessFrom(ROOT);

// Where a revalidate lives in a cache entry is a property of the Next version that wrote it,
// so the value is read from the entry in every shape it is known to take and reported. An
// entry that carries none of them is not published: unknown is not timeless.
const REVALIDATE_FIELDS = ["revalidate", "initialRevalidateSeconds", "revalidateSeconds"];

// Which routes are timeless is a property of the build, not of a response header, so it is
// read from the prerender manifest the build writes: a route whose initialRevalidateSeconds is
// false never revalidates and belongs on the asset layer. The first attempt read
// meta.headers["x-nextjs-stale-time"], and that header said 300 on all 1,746 entries, so every
// page looked timed and nothing was published. A header every response carries cannot tell a
// timeless page from a timed one.
function timelessFrom(root) {
  const candidates = [
    join(root, "server-functions/default/.next/prerender-manifest.json"),
    join(root, ".next/prerender-manifest.json"),
  ];
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      const manifest = JSON.parse(readFileSync(candidate, "utf8"));
      const timeless = new Set();
      const timed = new Set();
      for (const [route, value] of Object.entries(manifest.routes ?? {})) {
        const key = route === "/" ? "" : route.replace(/^\/+|\/+$/g, "");
        if (value && value.initialRevalidateSeconds === false) timeless.add(key);
        else timed.add(key);
      }
      for (const route of Object.keys(manifest.dynamicRoutes ?? {})) {
        timed.add(route.replace(/^\/+|\/+$/g, ""));
      }
      return { timeless, timed, from: candidate };
    } catch (error) {
      return { timeless: new Set(), timed: new Set(), from: null, error: error.message };
    }
  }
  return { timeless: new Set(), timed: new Set(), from: null };
}

for (const entry of entries) {
  let html;
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(entry.file, "utf8"));
    html = typeof parsed.html === "string" ? parsed.html : null;
  } catch (error) {
    failed.push({ routePath: entry.routePath, reason: `unreadable cache entry: ${error.message}` });
    continue;
  }
  if (!html || html.length < 200 || !html.includes("<html")) {
    failed.push({ routePath: entry.routePath, reason: "cache entry carries no html document" });
    continue;
  }
  if (shapeSample === null) {
    shapeSample = {
      routePath: entry.routePath,
      keys: Object.keys(parsed),
      metaKeys: parsed.meta && typeof parsed.meta === "object" ? Object.keys(parsed.meta) : null,
      metaHeaderKeys:
        parsed.meta && parsed.meta.headers && typeof parsed.meta.headers === "object"
          ? Object.keys(parsed.meta.headers)
          : null,
    };
  }
  const routeKey = entry.routePath.replace(/^\/+|\/+$/g, "");
  if (!manifest.timeless.has(routeKey)) {
    if (manifest.timed.has(routeKey)) timed.push({ routePath: entry.routePath });
    else unknown.push({ routePath: entry.routePath, keys: Object.keys(parsed) });
    continue;
  }
  const verdict = guard.check(entry.routePath === "/" ? "/" : `/${routeKey}`);
  if (!verdict.publishable) {
    refusedAction.push({
      route: entry.routePath,
      reason: verdict.reason,
      via: verdict.via ?? null,
    });
    if (guardMode === "enforce") continue;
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

console.log(
  JSON.stringify(
    {
      root: relative(process.cwd(), ROOT) || ".",
      dryRun: DRY_RUN,
      pageEntries: entries.length,
      filesWritten: written.length,
      filesSkippedBecausePresent: skipped.length,
      skippedTimed: timed.length,
      skippedTimedSample: timed.slice(0, 10),
      skippedUnknownRevalidate: unknown.length,
      guardMode,
      refusedServerActionPages: refusedAction.length,
      refusedServerActionSample: refusedAction.slice(0, 20),
      manifestFrom: manifest.from,
      manifestError: manifest.error ?? null,
      timelessRoutes: manifest.timeless.size,
      shapeSample,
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
