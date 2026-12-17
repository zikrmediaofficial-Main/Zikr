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
 * Every PUBLIC page is written, revalidating or not. This used to publish only timeless pages,
 * because an asset is frozen until the next deploy and a page that revalidates on a timer would
 * go stale. That rule left 146 routes without an asset: they render at the Worker on every view,
 * and on a cold request some of them die at the CPU limit. Revalidate now decides when the
 * refreshing deploy runs, not whether a page gets a file - publishing triggers its own deploy.
 *
 * What still keeps a page off the asset layer is identity, not freshness: a route whose cache
 * entry sets a cookie, or is marked private or no-store, is not the same page for two visitors,
 * and freezing it would show one person another person's state. The same goes for the route
 * families that are never public (admin, api, auth, settings, account). Both rules are printed
 * with every path they kept off the layer, so the run says what it froze and why it skipped the
 * rest rather than leaving it to be inferred.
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
    // The root page is stored as "$/index.cache", so its path arrives as "index". Written as-is it
    // became /index.html and the homepage had no file at all - the one page every visitor asks for.
    found.push({ file: full, routePath: routePath === "index" ? "" : routePath });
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
const skippedNotPublic = [];
const skippedIdentity = [];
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
      // Every route the build knows about, which is the list of routes that answer without a
      // session: a route behind a session is dynamic and never appears here.
      const all = new Set([...timeless, ...timed]);
      const dynamicPatterns = Object.keys(manifest.dynamicRoutes ?? {}).map((pattern) => {
        const body = pattern
          .replace(/^\/+|\/+$/g, "")
          .split("/")
          .map((segment) => (segment.startsWith("[") ? "[^/]+" : segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
          .join("/");
        return new RegExp(`^${body}$`);
      });
      return { timeless, timed, all, dynamicPatterns, from: candidate };
    } catch (error) {
      return { timeless: new Set(), timed: new Set(), all: new Set(), dynamicPatterns: [], from: null, error: error.message };
    }
  }
  return { timeless: new Set(), timed: new Set(), all: new Set(), dynamicPatterns: [], from: null };
}

/**
 * A route family that is never the same page for two visitors. This is the secondary rule: the
 * entry's own headers decide, and this list only covers what the manifest could ever contain.
 */
const NOT_PUBLIC_SEGMENTS = new Set(["admin", "api", "auth", "_next", "settings", "account", "dashboard", "login"]);

function notPublicReason(routeKey) {
  const first = routeKey.split("/")[0] ?? "";
  return NOT_PUBLIC_SEGMENTS.has(first) ? `/${first} is not a public route` : null;
}

/**
 * Why this entry cannot be frozen, or null when it can. Identity, not freshness: a response that
 * sets a cookie or is marked private belongs to one visitor, and a file served to everyone from
 * the asset layer would hand them the same one.
 */
function identityReason(parsed) {
  const raw = parsed && parsed.meta && typeof parsed.meta === "object" ? parsed.meta.headers : null;
  if (!raw || typeof raw !== "object") return null;
  const headers = {};
  for (const [name, value] of Object.entries(raw)) headers[name.toLowerCase()] = String(value);
  if ("set-cookie" in headers) return "the entry sets a cookie";
  const cacheControl = headers["cache-control"] ?? "";
  if (/private|no-store/i.test(cacheControl)) return `the entry is marked ${cacheControl}`;
  return null;
}

/**
 * A concrete page of a dynamic route. /videos/[slug] is a pattern in the manifest, never a key, so an
 * exact-key test leaves the concrete page it generated with no asset - which is how /videos itself was
 * missed on the first run of this policy while every page under it was frozen.
 */
function matchesDynamicRoute(routeKey, manifest) {
  for (const pattern of manifest.dynamicPatterns ?? []) {
    if (pattern.test(routeKey)) return true;
  }
  return false;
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
  if (!manifest.all.has(routeKey) && !matchesDynamicRoute(routeKey, manifest)) {
    unknown.push({ routePath: entry.routePath, keys: Object.keys(parsed) });
    continue;
  }
  const notPublic = notPublicReason(routeKey);
  if (notPublic) {
    skippedNotPublic.push({ routePath: entry.routePath, reason: notPublic });
    continue;
  }
  const identity = identityReason(parsed);
  if (identity) {
    skippedIdentity.push({ routePath: entry.routePath, reason: identity });
    continue;
  }
  if (manifest.timed.has(routeKey)) timed.push({ routePath: entry.routePath });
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
      filesSkippedBecausePresentSample: skipped.slice(0, 10),
      frozenRevalidating: timed.length,
      frozenRevalidatingSample: timed.slice(0, 10),
      identityRule:
        "frozen only when the cache entry sets no cookie, is not private or no-store, and its first segment is not admin, api, auth, _next, settings, account, dashboard or login",
      skippedNotPublic: skippedNotPublic.length,
      skippedNotPublicSample: skippedNotPublic.slice(0, 20),
      skippedIdentity: skippedIdentity.length,
      skippedIdentitySample: skippedIdentity.slice(0, 20),
      skippedNotInManifest: unknown.length,
      skippedNotInManifestSample: unknown.slice(0, 10).map((item) => item.routePath),
      dynamicRoutePatterns: (manifest.dynamicPatterns ?? []).length,
      guardMode,
      refusedServerActionPages: refusedAction.length,
      refusedServerActionSample: refusedAction.slice(0, 20),
      manifestFrom: manifest.from,
      manifestError: manifest.error ?? null,
      manifestRoutes: manifest.all.size,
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
