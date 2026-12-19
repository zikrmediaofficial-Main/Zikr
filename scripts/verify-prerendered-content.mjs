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
 * So this reads the html scripts/extract-prerendered-html.mjs just wrote to the asset layer and
 * fails the deploy before the upload. Two checks, and the second one is the one that generalises:
 *
 * 1. Counts. Each entry in the config's `counts` list is a pattern whose first group is a number
 *    the page prints about its own collection ("160 مقالة", "59 videos published inside ZIKR").
 *    The pattern is applied to every page file on the asset layer, so no per-route declaration is
 *    needed, and the count this build baked is compared with the count the previous build is
 *    serving right now. A route that was populated and came back empty fails the deploy, named by
 *    route, collection and both numbers. This is what catches a route nobody remembered to
 *    declare - which is how the defect got through in the first place - and it does not care if
 *    a page later rewords its empty state, because it never reads the empty state.
 *
 * 2. Markers. The config's `pages` list names empty-state text for the routes that have one. This
 *    is the belt to the count's braces: it covers a route that prints no count of its own, and it
 *    is the only check for such a route. It also fails when a declared marker no longer appears in
 *    the component that renders it, because a guard matching text that cannot appear is not a
 *    guard.
 *
 * 3. Page shape. The two checks above both need the page to say something about itself: a count,
 *    or a declared empty state. A page that does neither (/hadith, /duas, /kids, /mushaf/*) has
 *    nothing to say, so this compares the page itself with what the previous build serves for the
 *    same path: how many bytes it is, and how many internal links it offers. A page that loses
 *    more than half of either has baked empty, whatever it prints and whether or not anybody
 *    declared it. Chrome and layout are in both numbers, so the comparison is relative and the
 *    floors (2,000 bytes, 10 links) keep it to pages where half is a real loss. --allow-shrink
 *    releases a deliberate large removal, and says in the log that the verdict was a human's.
 *
 * Scope, stated so nobody reads more into a pass than it earns:
 *
 *   - The previous build is production as it stands before Deploy, so a route that is not served
 *     from the asset layer is not compared: the guard sees the file it just wrote, not the page.
 *   - The shape comparison is capped at 48 routes per deploy, with every declared page and every
 *     counted route always included and the rest spread evenly across the asset layer. The routes
 *     beyond the cap are listed in the log as not compared, so the cap cannot read as coverage.
 *   - A route that stops printing its count entirely cannot be compared, and is reported as a
 *     warning rather than a pass, because the guard cannot tell "no articles" from "no subtitle".
 *   - If the previous build cannot be read, the comparison is reported as not made. It is not a
 *     pass, and the marker half is then the only thing standing.
 */
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const argv = process.argv;
const valueOf = (flag, fallback) => {
  const index = argv.indexOf(flag);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
};
const flagOn = flag => argv.includes(flag);

const ROOT = valueOf("--root", ".open-next");
const CONFIG = valueOf("--config", "config/prerendered-content-markers.json");
// The previous build is what production is serving while this one is being built: the deploy has
// not happened yet, so these pages are still the last deploy's files. --previous-dir reads the
// same thing from disk, which is how the guard is proved without a network.
const PREVIOUS_URL = valueOf(
  "--previous-url",
  "https://zikrmediaofficial.dpdns.org"
);
const PREVIOUS_DIR = valueOf("--previous-dir", "");
const PREVIOUS_TIMEOUT_MS = Number(valueOf("--previous-timeout-ms", "20000"));
const COMPARE_PREVIOUS = !flagOn("--no-previous");
// The page-shape half: a page that lost most of its bytes or most of its links between builds
// baked empty, whatever it prints and whoever remembered to declare it. --allow-shrink exists so
// a deliberate large removal has a release valve that leaves a line in the log rather than a
// threshold somebody quietly raises at 3am.
const COMPARE_PAGE_SHAPE = !flagOn("--no-page-shape");
const PAGE_COMPARE_CAP = Number(valueOf("--page-compare-cap", "48"));
const ALLOW_SHRINK = new Set(
  (valueOf("--allow-shrink", "") || "")
    .split(",")
    .map(route => route.trim())
    .filter(Boolean)
);
// Fetches are cheap but the site is not a test fixture: six at a time, not six hundred.
const PREVIOUS_CONCURRENCY = 6;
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

// Both shapes the extractor writes resolve to the same route: quran.html and quran/index.html.
function routeOf(file, root) {
  const rel = relative(root, file).split("\\").join("/");
  const stripped = rel.endsWith("/index.html")
    ? rel.slice(0, -"/index.html".length)
    : rel.slice(0, -".html".length);
  if (!stripped || stripped === "index") return "/";
  return `/${stripped}`;
}

/**
 * Every number this page prints about a collection it renders. A page repeats its own count in
 * the RSC flight payload as well as the markup, so the matches are collected and the largest is
 * used: the payload and the visible subtitle carry the same number, and taking the largest means
 * a page that printed 0 in one place and 160 in another could not hide behind the zero.
 */
function countsFor(html, route, countDefs) {
  const found = new Map();
  for (const def of countDefs) {
    if (Array.isArray(def.routes) && !def.routes.includes(route)) continue;
    let pattern;
    try {
      pattern = new RegExp(def.pattern, "g");
    } catch (error) {
      throw new Error(
        `count pattern for "${def.collection}" is not a valid regex: ${error.message}`
      );
    }
    const values = [];
    let match;
    while ((match = pattern.exec(html)) !== null) {
      const value = Number(match[1]);
      if (Number.isFinite(value)) values.push(value);
      if (match.index === pattern.lastIndex) pattern.lastIndex += 1;
    }
    if (values.length === 0) continue;
    const value = Math.max(...values);
    const key = `${def.collection}\u0000${def.label ?? def.collection}`;
    const existing = found.get(key);
    if (existing === undefined || value > existing.value) {
      found.set(key, {
        collection: def.collection,
        label: def.label ?? def.collection,
        value,
        distinct: [...new Set(values)].sort((a, b) => a - b),
      });
    }
  }
  return [...found.values()];
}

/**
 * What a page is made of, for the comparison that needs no knowledge of the page: how many bytes
 * it is, and how many links it offers. Both are relative to the previous build, because the
 * absolute numbers differ per route and the layout's own chrome is in both.
 */
function shapeOf(html) {
  const internal = (html.match(/href="\//g) ?? []).length;
  const absolute = (
    html.match(/href="https:\/\/zikrmediaofficial\.dpdns\.org/g) ?? []
  ).length;
  return { bytes: Buffer.byteLength(html, "utf8"), links: internal + absolute };
}

function previousFileFor(route) {
  const bare = route === "/" ? "" : route.slice(1);
  const candidates = [
    join(PREVIOUS_DIR, `${bare}.html`),
    join(PREVIOUS_DIR, bare, "index.html"),
  ];
  if (!bare) candidates.unshift(join(PREVIOUS_DIR, "index.html"));
  return candidates.find(candidate => existsSync(candidate));
}

async function readPrevious(route) {
  if (PREVIOUS_DIR) {
    const file = previousFileFor(route);
    if (!file)
      return {
        error: `no previous-build file for ${route} under ${PREVIOUS_DIR}`,
      };
    return { html: readFileSync(file, "utf8"), from: file };
  }
  if (!PREVIOUS_URL) return { error: "no previous-build source configured" };
  const base = PREVIOUS_URL.endsWith("/") ? PREVIOUS_URL : `${PREVIOUS_URL}/`;
  const url = new URL(route === "/" ? "" : route.slice(1), base).toString();
  const headers = {
    accept: "text/html",
    "user-agent":
      "ZIKR deploy guard (prerendered content, https://zikrmediaofficial.dpdns.org)",
  };
  // The zone has a rule for scripted clients; the workflow gives this step the same header the
  // rest of its checks use, so the guard is not refused by the edge and read as "nothing to see".
  if (process.env.ZIKR_CI_SMOKE_TOKEN)
    headers["x-zikr-ci-smoke"] = process.env.ZIKR_CI_SMOKE_TOKEN;
  try {
    const response = await fetch(url, {
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(PREVIOUS_TIMEOUT_MS),
    });
    if (!response.ok)
      return { error: `${url} answered ${response.status}`, from: url };
    return { html: await response.text(), from: url };
  } catch (error) {
    return { error: `${url} could not be read: ${error.message}`, from: url };
  }
}

if (!existsSync(CONFIG)) {
  console.error(
    `[prerendered-content] no marker config at ${CONFIG}; nothing is verified`
  );
  process.exit(1);
}
const config = JSON.parse(readFileSync(CONFIG, "utf8"));
const pages = Array.isArray(config.pages) ? config.pages : [];
const countDefs = Array.isArray(config.counts) ? config.counts : [];

const stale = [];
for (const page of pages) {
  const source = page.source;
  if (!source || !existsSync(source)) {
    stale.push({
      route: page.route,
      reason: `source file not found: ${source ?? "(none)"}`,
    });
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
  const route = routeOf(file, assetsRoot);
  if (!byRoute.has(route)) byRoute.set(route, []);
  byRoute.get(route).push(file);
}

const failures = [];
const regressions = [];
const shrunk = [];
const uncompared = [];
const warnings = [];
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

// The count half: every page on the asset layer, declared or not.
const countsByRoute = new Map();
for (const [route, routeFiles] of byRoute) {
  const merged = new Map();
  for (const file of routeFiles) {
    const html = readFileSync(file, "utf8");
    for (const count of countsFor(html, route, countDefs)) {
      const key = `${count.collection}\u0000${count.label}`;
      const existing = merged.get(key);
      if (existing === undefined || count.value > existing.value) {
        merged.set(key, {
          ...count,
          file: relative(ROOT, file).split("\\").join("/"),
        });
      }
    }
  }
  if (merged.size > 0) countsByRoute.set(route, [...merged.values()]);
}

let routesCompared = 0;
let comparisonsMade = 0;
let shapesCompared = 0;
let routesSkipped = [];

// Which routes the previous build is asked about: every declared page, every route that prints a
// count, and then a spread across everything else on the asset layer up to the cap. The spread is
// what covers a route nobody has thought about yet; the cap keeps a family of hundreds of pages
// from turning every deploy into a crawl of the site.
function selectRoutesForComparison() {
  const declared = pages
    .map(page => page.route)
    .filter(route => byRoute.has(route));
  const withCounts = [...countsByRoute.keys()];
  const chosen = new Set([...declared, ...withCounts]);
  const rest = [...byRoute.keys()].filter(route => !chosen.has(route)).sort();
  const room = Math.max(0, PAGE_COMPARE_CAP - chosen.size);
  if (room > 0 && rest.length > 0) {
    const take = Math.min(room, rest.length);
    const step = rest.length / take;
    for (let k = 0; k < take; k += 1) chosen.add(rest[Math.floor(k * step)]);
  }
  routesSkipped = [...byRoute.keys()]
    .filter(route => !chosen.has(route))
    .sort();
  return [...chosen];
}

async function readPreviousFor(routes) {
  const results = new Map();
  let cursor = 0;
  const worker = async () => {
    while (cursor < routes.length) {
      const route = routes[cursor];
      cursor += 1;
      results.set(route, await readPrevious(route));
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(PREVIOUS_CONCURRENCY, routes.length) },
      worker
    )
  );
  return results;
}

if (COMPARE_PREVIOUS) {
  const routes = selectRoutesForComparison();
  const previousByRoute = await readPreviousFor(routes);

  for (const route of routes) {
    const counts = countsByRoute.get(route) ?? [];
    const previous = previousByRoute.get(route);
    if (!previous || previous.error) {
      uncompared.push({ route, reason: previous?.error ?? "not fetched" });
      continue;
    }
    routesCompared += 1;

    const previousCounts = new Map(
      countsFor(previous.html, route, countDefs).map(count => [
        count.collection,
        count,
      ])
    );
    for (const count of counts) {
      const before = previousCounts.get(count.collection);
      if (!before) {
        // The route did not print this count before. Nothing to compare, and not a failure: a
        // route that only just started printing its own total is an improvement.
        continue;
      }
      comparisonsMade += 1;
      if (before.value > 0 && count.value === 0) {
        regressions.push({
          route,
          collection: count.collection,
          label: count.label,
          previous: before.value,
          current: count.value,
          file: count.file,
          from: previous.from,
        });
      }
    }
    // A route that printed a count in the previous build and prints none at all now cannot be
    // compared, and silence would read as a pass. Say so instead of counting it as clean.
    for (const [collection, before] of previousCounts) {
      if (counts.some(count => count.collection === collection)) continue;
      if (before.value > 0) {
        warnings.push(
          `${route} printed ${before.value} ${before.label} in the previous build and prints no such count in this one (${previous.from}), so it could not be compared and is not covered`
        );
      }
    }

    // The shape of the page itself, which needs no knowledge of what it prints.
    if (!COMPARE_PAGE_SHAPE) continue;
    const currentFiles = byRoute.get(route) ?? [];
    if (currentFiles.length === 0) continue;
    const currentFile = currentFiles[0];
    const currentShape = shapeOf(readFileSync(currentFile, "utf8"));
    const previousShape = shapeOf(previous.html);
    // A page that was already tiny has no room to lose half of itself, and a page with a handful
    // of links can lose two to a design tweak. Both floors keep the comparison to pages where
    // half is a real loss.
    const lostBytes =
      previousShape.bytes >= 2000 &&
      currentShape.bytes < previousShape.bytes * 0.5;
    const lostLinks =
      previousShape.links >= 10 &&
      currentShape.links < previousShape.links * 0.5;
    if (!lostBytes && !lostLinks) continue;
    shapesCompared += 1;
    const entry = {
      route,
      before: previousShape,
      after: currentShape,
      from: previous.from,
      file: relative(ROOT, currentFile).split("\\").join("/"),
    };
    if (ALLOW_SHRINK.has(route)) {
      warnings.push(
        `${route} lost most of its content between builds (${previousShape.bytes} -> ${currentShape.bytes} bytes, ${previousShape.links} -> ${currentShape.links} links) and was allowed by --allow-shrink; if that was not deliberate, the page is empty on production`
      );
    } else {
      shrunk.push(entry);
    }
  }
} else {
  warnings.push(
    "the previous-build comparison was switched off (--no-previous), so only the declared markers were checked"
  );
}

const previousLabel = PREVIOUS_DIR
  ? `previous build at ${PREVIOUS_DIR}`
  : PREVIOUS_URL;
const countSummary = [...countsByRoute.entries()]
  .map(
    ([route, counts]) =>
      `${route} ${counts.map(c => `${c.value} ${c.label}`).join(", ")}`
  )
  .join("; ");

const lines = [
  `[prerendered-content] scanned ${files.length} published page files, ${pagesChecked} of ${pages.length} declared pages are on the asset layer`,
  ...(notPublished.length
    ? [
        `[prerendered-content] declared but not published (nothing to check): ${notPublished.join(", ")}`,
      ]
    : []),
  `[prerendered-content] ${markersChecked} marker checks, ${failures.length} hit, ${stale.length} stale`,
  `[prerendered-content] printed counts: ${countSummary || "no published page printed a count"}`,
  COMPARE_PREVIOUS && !COMPARE_PAGE_SHAPE
    ? `[prerendered-content] page-shape comparison switched off (--no-page-shape), so a page that baked empty without changing its printed count was not checked`
    : null,
].filter(line => line !== null);
const linesRest = [
  COMPARE_PREVIOUS
    ? `[prerendered-content] previous build (${previousLabel}): ${routesCompared} page(s) compared, ${comparisonsMade} count comparison(s), ${shapesCompared} page(s) that lost more than half of themselves, ${uncompared.length} route(s) unreadable`
    : `[prerendered-content] previous build: comparison switched off`,
  ...(COMPARE_PREVIOUS && routesSkipped.length
    ? [
        `[prerendered-content] not compared, beyond the cap of ${PAGE_COMPARE_CAP}: ${routesSkipped.length} route(s) (${routesSkipped.slice(0, 12).join(", ")}${routesSkipped.length > 12 ? ", ..." : ""})`,
      ]
    : []),
];
lines.push(...linesRest);
for (const failure of failures) {
  lines.push(
    `  FAIL ${failure.file}: carries its "${failure.marker}" state, so the file would serve it until the next deploy`
  );
}
for (const regression of regressions) {
  lines.push(
    `  FAIL ${regression.route}: ${regression.label} went from ${regression.previous} in the previous build (${regression.from}) to ${regression.current} in this one (${regression.file}). ` +
      `The published file would serve the empty state for ${regression.collection} until the next deploy.`
  );
}
for (const entry of shrunk) {
  const lost = Math.round((1 - entry.after.bytes / entry.before.bytes) * 100);
  lines.push(
    `  FAIL ${entry.route}: the page shrank from ${entry.before.bytes} bytes in the previous build (${entry.from}) to ${entry.after.bytes} in this one (${entry.file}, ${lost}% smaller), and its links from ${entry.before.links} to ${entry.after.links}. ` +
      `A page that loses most of itself between builds has baked empty, and the published file would serve that until the next deploy.`
  );
}
for (const entry of stale) {
  lines.push(`  FAIL ${entry.route}: ${entry.reason}`);
}
for (const entry of uncompared) {
  lines.push(
    `  WARN ${entry.route}: previous build not read (${entry.reason}), so no count comparison was made for it; only its declared markers were checked`
  );
}
for (const warning of warnings) {
  lines.push(`  WARN ${warning}`);
}
for (const line of lines) console.log(line);

if (process.env.GITHUB_STEP_SUMMARY) {
  const summary = [
    "### Prerendered content guard",
    "",
    `- page files scanned: ${files.length}`,
    `- declared pages on the asset layer: ${pagesChecked} of ${pages.length}`,
    `- empty-state hits: ${failures.length}`,
    `- count regressions: ${regressions.length}`,
    `- pages that lost most of their bytes or links: ${shrunk.length}`,
    `- count comparisons made against the previous build: ${comparisonsMade} over ${routesCompared} route(s)`,
    `- routes whose previous count could not be read: ${uncompared.length}`,
    `- stale markers: ${stale.length}`,
    ...(countSummary ? [`- printed counts: ${countSummary}`] : []),
    ...failures.map(f => `  - ${f.file}: ${f.marker}`),
    ...shrunk.map(
      s =>
        `  - ${s.route}: ${s.before.bytes} -> ${s.after.bytes} bytes, ${s.before.links} -> ${s.after.links} links (previous build: ${s.from})`
    ),
    ...regressions.map(
      r =>
        `  - ${r.route}: ${r.label} ${r.previous} -> ${r.current} (previous build: ${r.from})`
    ),
    ...stale.map(s => `  - ${s.route}: ${s.reason}`),
    ...uncompared.map(
      u => `  - ${u.route}: previous build unreadable (${u.reason})`
    ),
  ];
  try {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join("\n") + "\n");
  } catch {
    // a summary that cannot be written must not change the verdict
  }
}

if (
  failures.length > 0 ||
  stale.length > 0 ||
  regressions.length > 0 ||
  shrunk.length > 0
) {
  console.error(
    "[prerendered-content] refusing to publish: a timeless page carries its empty state, a collection that had content in the previous build baked empty, or a declared marker has drifted. " +
      "A page that can bake an empty state must keep its timer."
  );
  process.exit(1);
}
// The closing line has to describe the checks that actually ran. "Ok" over a comparison that was
// never made is the shape of every false green this file exists to stop.
if (!COMPARE_PREVIOUS) {
  console.log(
    "[prerendered-content] ok on the declared markers only: the previous-build count comparison was switched off, so a route that prints a count without being declared was not checked"
  );
} else if (uncompared.length > 0) {
  console.log(
    `[prerendered-content] ok with the previous build only partly read: ${comparisonsMade} count comparison(s) passed and the declared markers are clean, but ${uncompared.length} route(s) had no comparison (${uncompared.map(u => u.route).join(", ")})`
  );
} else {
  console.log(
    `[prerendered-content] ok: no declared page carries its empty state, and ${routesCompared} page(s) compared with the previous build found no collection that went from content to empty (${comparisonsMade} count comparison(s)). ` +
      (shapesCompared > 0
        ? `${shapesCompared} page(s) lost more than half of themselves and were allowed by --allow-shrink, so that verdict is a human's, not this guard's`
        : "No page lost more than half of itself.")
  );
}
