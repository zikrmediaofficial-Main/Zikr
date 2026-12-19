#!/usr/bin/env node
/**
 * A published page is frozen until the next deploy. That is safe for a page whose content only
 * changes at deploy, and unsafe for one that can bake a failure instead of its content.
 *
 * The rule, and the test to apply before dropping any timer:
 *
 *   A timer may only be dropped on a page whose content changes only at deploy.
 *
 * A page that reads live data carries a timer because that data moves. A page that reads nothing
 * that moves can be a file. The half that is easy to miss is the failure path: a page whose data
 * read can fail renders an empty state, and an empty state is not content that "only changes at
 * deploy" - it is a wrong page that a timer would have repaired within the hour.
 *
 * So this scans the html scripts/extract-prerendered-html.mjs just wrote to the asset layer for
 * the empty-state markers declared in config/prerendered-content-markers.json, and fails the
 * deploy before the upload. A broken build then stops the deploy instead of freezing a broken
 * site. It also fails when a declared marker no longer appears in the component that renders it,
 * because a guard matching text that cannot appear protects nothing.
 *
 * Scope, stated so nobody reads more into a pass than it earns: it checks the pages listed in the
 * config, not every published page. A page with an empty state that is not declared here is not
 * covered, and the fix is to declare it.
 */
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { ERROR_SHELL_MARKER, findErrorShells, findExemptErrorShells } from "./lib/error-shell.mjs";

const argv = process.argv;
const valueOf = (flag, fallback) => {
  const index = argv.indexOf(flag);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
};

const ROOT = valueOf("--root", ".open-next");
const CONFIG = valueOf("--config", "config/prerendered-content-markers.json");
const assetsRoot = join(ROOT, "assets");

function walk(dir, found = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, found);
    else if (entry.name.endsWith(".html")) found.push(full);
  }
  return found;
}

// The prerender cache holds one JSON entry per prerendered route, and its `html` is the
// document the deployment will serve for that route - whether or not the route is also on the
// asset layer. A page that is not in scripts/static-pages.json is still baked here, which is
// how /en/stories was serving a 200 error shell without ever being published as a file.
function walkCache(dir, found = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkCache(full, found);
    else if (entry.name.endsWith(".cache")) found.push(full);
  }
  return found;
}

// Both shapes the extractor writes resolve to the same route: quran.html and quran/index.html.
function routeOf(file) {
  const rel = relative(assetsRoot, file).split("\\").join("/");
  const stripped = rel.endsWith("/index.html")
    ? rel.slice(0, -"/index.html".length)
    : rel.slice(0, -".html".length);
  if (!stripped || stripped === "index") return "/";
  return `/${stripped}`;
}

if (!existsSync(CONFIG)) {
  console.error(`[prerendered-content] no marker config at ${CONFIG}; nothing is verified`);
  process.exit(1);
}
const config = JSON.parse(readFileSync(CONFIG, "utf8"));
const pages = Array.isArray(config.pages) ? config.pages : [];

const stale = [];
for (const page of pages) {
  const source = page.source;
  if (!source || !existsSync(source)) {
    stale.push({ route: page.route, reason: `source file not found: ${source ?? "(none)"}` });
    continue;
  }
  const text = readFileSync(source, "utf8");
  for (const entry of page.markers ?? []) {
    if (!text.includes(entry.marker)) {
      stale.push({
        route: page.route,
        reason: `marker "${entry.label}" no longer appears in ${source}`,
      });
    }
  }
}

const files = existsSync(assetsRoot) ? walk(assetsRoot) : [];
const byRoute = new Map();
for (const file of files) {
  const route = routeOf(file);
  if (!byRoute.has(route)) byRoute.set(route, []);
  byRoute.get(route).push(file);
}

// Every document this deployment can serve for a page, read for the marker Next writes when a
// render throws. A shell is served with the status of whatever threw, and a page's status is
// 200, so this is the only check in the pipeline that can see one.
const shellEntries = [];
for (const file of files) {
  shellEntries.push({
    route: routeOf(file),
    html: readFileSync(file, "utf8"),
    source: relative(ROOT, file).split("\\").join("/"),
  });
}
for (const file of walkCache(join(ROOT, "cache"))) {
  const marker = file.lastIndexOf("/$/");
  if (marker === -1) continue;
  let entry;
  try {
    entry = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    continue;
  }
  shellEntries.push({
    route: "/" + file.slice(marker + 3).replace(/\.cache$/, ""),
    html: entry?.html,
    source: relative(ROOT, file).split("\\").join("/"),
  });
}
const errorShells = findErrorShells(shellEntries);
// Exempt routes are skipped before detection, so this count is the only thing that separates
// "the scan looked and found nothing" from "the scan was never asked". Both print 0 found.
const exemptShells = findExemptErrorShells(shellEntries);

// A scan that read nothing must not pass. The deploy publishes about 1,720 prerendered documents,
// so zero means the tree was not where this script looked - and a guard that reports success for
// finding nothing is the shape of guard that lets the defect through.
if (shellEntries.length === 0) {
  console.error(
    `[prerendered-content] refusing to pass: no prerendered document was found under ${ROOT}. ` +
      "A scan that read nothing has not checked anything.",
  );
  process.exit(1);
}

const failures = [];
let pagesChecked = 0;
let markersChecked = 0;
const notPublished = [];

for (const page of pages) {
  const candidates = byRoute.get(page.route) ?? [];
  if (candidates.length === 0) {
    notPublished.push(page.route);
    continue;
  }
  pagesChecked += 1;
  for (const file of candidates) {
    const html = readFileSync(file, "utf8");
    for (const entry of page.markers ?? []) {
      markersChecked += 1;
      if (html.includes(entry.marker)) {
        failures.push({
          route: page.route,
          file: relative(ROOT, file).split("\\").join("/"),
          marker: entry.label,
          text: entry.marker,
        });
      }
    }
  }
}

const lines = [
  `[prerendered-content] scanned ${files.length} published page files, ${pagesChecked} of ${pages.length} declared pages are on the asset layer`,
  ...(notPublished.length ? [`[prerendered-content] declared but not published (nothing to check): ${notPublished.join(", ")}`] : []),
  `[prerendered-content] ${markersChecked} marker checks, ${failures.length} hit, ${stale.length} stale`,
  `[prerendered-content] ${shellEntries.length} prerendered documents read for an error shell, ${errorShells.length} found, ${exemptShells.length} exempt`,
  // Name them: a count alone tells a reader the exemption did something, not what it covered.
  ...(exemptShells.length
    ? [`[prerendered-content] exempt, an error document on purpose: ${exemptShells.map((s) => s.route).join(", ")}`]
    : []),
];
for (const shell of errorShells) {
  lines.push(
    `  FAIL ${shell.route}: this document is an error shell (${ERROR_SHELL_MARKER}), so the route answers with the status of whatever threw - 200 for a page. Source: ${shell.source}`,
  );
}
for (const failure of failures) {
  lines.push(`  FAIL ${failure.file}: carries its "${failure.marker}" state, so the file would serve it until the next deploy`);
}
for (const entry of stale) {
  lines.push(`  FAIL ${entry.route}: ${entry.reason}`);
}
for (const line of lines) console.log(line);

if (process.env.GITHUB_STEP_SUMMARY) {
  const summary = [
    "### Prerendered content guard",
    "",
    `- page files scanned: ${files.length}`,
    `- declared pages on the asset layer: ${pagesChecked} of ${pages.length}`,
    `- empty-state hits: ${failures.length}`,
    `- stale markers: ${stale.length}`,
    `- error shells: ${errorShells.length}`,
    ...failures.map((f) => `  - ${f.file}: ${f.marker}`),
    ...stale.map((s) => `  - ${s.route}: ${s.reason}`),
    ...errorShells.map((s) => `  - ${s.route}: error shell at ${s.source}`),
  ];
  try {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join("\n") + "\n");
  } catch {
    // a summary that cannot be written must not change the verdict
  }
}

if (failures.length > 0 || stale.length > 0 || errorShells.length > 0) {
  console.error(
    "[prerendered-content] refusing to publish: a timeless page carries its empty state, a declared marker has drifted, " +
      "or a prerendered page is an error shell. A page that can bake an empty state must keep its timer; a page whose " +
      "render throws must not be prerendered at all.",
  );
  process.exit(1);
}
console.log("[prerendered-content] ok: no declared page carries its empty state, and no prerendered document is an error shell");
