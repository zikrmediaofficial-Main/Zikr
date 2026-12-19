/**
 * Every route in scripts/static-pages.json must be a page that exists.
 *
 * The file lists the routes whose prerendered HTML is copied into the asset layer, so a route in
 * it is a promise that a prerendered document exists to copy. On 19 December 2026 #1292 deleted
 * the /duas page and turned it into a next.config.ts redirect rule, and left the entry here. The
 * publish step then looked for a document for a page that no longer existed, found none, and its
 * own guard fired - `[static-pages] no prerendered html for: /duas`, exit 1 - four steps into a
 * production deploy on affd5097. The guard was right and it was four steps too late: a list that
 * names a deleted page is a mistake a pull request can see.
 *
 * The rule this test enforces is deliberately narrow. An entry must resolve to a page.tsx in the
 * source tree. A route served by a redirect rule is NOT acceptable here even though the URL still
 * answers, because a rule renders nothing: there is no prerendered document to publish, and the
 * publish step will fail on it. The two facts a reader needs are both in the message - whether a
 * rule took the route over, or whether the route is simply gone.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const appDir = join(root, "src", "app");
const CONFIG = join(root, "scripts", "static-pages.json");

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "page.tsx") out.push(full);
  }
  return out;
}

// A route group - (ar), (en) - is a directory that does not appear in the URL.
function routeOfPage(file) {
  const rel = relative(appDir, file).split(sep).join("/");
  const segments = rel
    .replace(/\/?page\.tsx$/, "")
    .split("/")
    .filter(Boolean)
    .filter((segment) => !/^\(.+\)$/.test(segment));
  return segments.length ? `/${segments.join("/")}` : "/";
}

const routes = new Set(walk(appDir).map(routeOfPage));

const config = JSON.parse(readFileSync(CONFIG, "utf8"));
const pages = Array.isArray(config.pages) ? config.pages : [];
const prefixes = Array.isArray(config.prefixes) ? config.prefixes : [];

// A guard that reads nothing proves nothing, and an emptied list would pass silently.
assert.ok(pages.length > 0, `${CONFIG} must list the published routes; it lists none`);

const nextConfig = existsSync(join(root, "next.config.ts"))
  ? readFileSync(join(root, "next.config.ts"), "utf8")
  : "";
const edgeRules = existsSync(join(root, "public", "_redirects"))
  ? readFileSync(join(root, "public", "_redirects"), "utf8")
  : "";

function ruleFor(route) {
  const inNextConfig = nextConfig.includes(`source: '${route}'`) || nextConfig.includes(`source: "${route}"`);
  if (inNextConfig) return "next.config.ts";
  const inEdge = edgeRules
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .some((line) => line.split(" ")[0] === route);
  return inEdge ? "public/_redirects" : null;
}

const violations = [];
for (const route of pages) {
  if (routes.has(route)) continue;
  const rule = ruleFor(route);
  violations.push(
    rule
      ? `${route} is listed in scripts/static-pages.json but its page is gone and ${rule} serves it as a redirect now. ` +
        `A rule renders no document, so there is nothing to publish and the deploy's publish step will fail on it. ` +
        `Remove the entry.`
      : `${route} is listed in scripts/static-pages.json and no page exists for it, and no redirect rule serves it either. ` +
        `Either the route was deleted (remove the entry) or the entry is a typo.`,
  );
}

for (const prefix of prefixes) {
  if ([...routes].some((route) => route.startsWith(prefix))) continue;
  violations.push(
    `${prefix} is listed under prefixes in scripts/static-pages.json and no page starts with it, so the publish step ` +
      `would find nothing under it and refuse.`,
  );
}

assert.deepEqual(
  violations,
  [],
  ["scripts/static-pages.json names routes that cannot be published.", ...violations].join("\n  "),
);

console.log(
  `static-pages-exist: ok (${pages.length} routes and ${prefixes.length} prefixes, every one a page that exists; ${routes.size} page routes discovered)`,
);
