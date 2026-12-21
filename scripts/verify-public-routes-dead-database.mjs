#!/usr/bin/env node
/**
 * Walk every public route of a build made against a dead database.
 *
 * WHY. The site must keep serving readers while Supabase is restricted. The only proof that
 * counts is a build pointed at a host that cannot answer, served the way production serves it
 * (the built Worker), with every public route loaded in both languages, signed out.
 *
 * HOW ROUTES ARE ENUMERATED. Not from a list a person wrote:
 *   1. .next/prerender-manifest.json - every route the build actually prerendered, which is the
 *      set of URLs the deployment can answer without rendering anything at request time.
 *   2. /sitemap.xml from the served Worker - the concrete URLs of dynamic sections (hadith books,
 *      prophets, companions, articles, videos) as the build bakes them.
 *   3. src/app/**\/page.tsx - the route SHAPES, used only for a coverage count: how many shapes
 *      the walk actually reached. A shape reached by no URL is printed, not silently dropped.
 * The union of 1 and 2 is walked. Zero URLs is a red job, never a green one with nothing checked.
 *
 * HOW A RESULT IS CLASSIFIED. By the page's own text, not by bytes and not by status alone:
 *   serves       2xx and the main region carries real text (>= 300 letters, no error wording)
 *   degraded     2xx but the main region is thin or carries error wording
 *   fails        non-2xx, empty body, or no main-region text at all
 *   edge         a Cloudflare interstitial. Counted separately: it is neither a pass nor a fail,
 *                because it says nothing about the app. Any edge body is a red job - the walk did
 *                not measure the route.
 *
 * Usage: node scripts/verify-public-routes-dead-database.mjs --base http://127.0.0.1:8787
 * Exit: 0 only when at least one URL was walked and no route failed.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const BASE = argOf("--base", "http://127.0.0.1:8787").replace(/\/$/, "");
const OUT_JSON = argOf("--out", "public-routes-dead-database.json");
const OUT_MD = argOf("--summary", "public-routes-dead-database.md");

const REAL_TEXT_LETTERS = 300;
// A route that hangs is a result, not a reason for the job to sit there. The dead host is the
// discard port so connections are refused at once; this covers the case where a route reaches a
// host that never answers, which on a blackholed host would otherwise stall the whole walk.
const REQUEST_TIMEOUT_MS = 20000;
const EDGE_MARKERS = [
  "Attention Required! | Cloudflare",
  "Just a moment...",
  "cf-error-details",
  "Checking your browser before accessing",
];
const ERROR_MARKERS = [
  "حدث خطأ",
  "تعذّر تحميل",
  "تعذر تحميل",
  "الصفحة غير متاحة",
  "Something went wrong",
  "Application error",
  "Internal Server Error",
  "Service Unavailable",
  "This page could not be found",
];

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
}

function visibleText(html) {
  const main = html.match(/<main[\s\S]*?<\/main>/i);
  const scope = main ? main[0] : (html.match(/<body[\s\S]*?<\/body>/i) || [html])[0];
  const stripped = scope
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<template[\s\S]*?<\/template>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(stripped).replace(/\s+/g, " ").trim();
}

function letterCount(text) {
  const m = text.match(/\p{L}/gu);
  return m ? m.length : 0;
}

function isEdgeBody(html) {
  const head = html.slice(0, 20000);
  return EDGE_MARKERS.some((m) => head.includes(m));
}

function errorWording(text) {
  return ERROR_MARKERS.find((m) => text.includes(m)) || null;
}

function readPrerenderRoutes() {
  const paths = [".next/prerender-manifest.json", ".open-next/assets/cdn-cgi/_next_cache/prerender-manifest.json"];
  for (const p of paths) {
    if (!existsSync(p)) continue;
    try {
      const manifest = JSON.parse(readFileSync(p, "utf8"));
      const routes = Object.keys(manifest.routes || {});
      if (routes.length) return { routes, source: p };
    } catch (err) {
      console.log(`[enumerate] could not parse ${p}: ${err.message}`);
    }
  }
  return { routes: [], source: null };
}

async function readSitemapUrls() {
  const urls = new Set();
  const seen = [];
  for (const path of ["/sitemap.xml", "/en/sitemap.xml"]) {
    try {
      const res = await fetch(BASE + path, { redirect: "follow", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      const body = await res.text();
      if (res.status !== 200 || isEdgeBody(body)) {
        seen.push(`${path} -> ${res.status}${isEdgeBody(body) ? " (edge body)" : ""}`);
        continue;
      }
      const locs = [...body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
      for (const loc of locs) {
        try {
          const u = new URL(loc);
          urls.add(u.pathname + (u.search || ""));
        } catch {
          /* a loc that is not a URL is a sitemap defect, not a route */
        }
      }
      seen.push(`${path} -> ${res.status}, ${locs.length} locs`);
    } catch (err) {
      seen.push(`${path} -> ${err.message}`);
    }
  }
  return { urls: [...urls], seen };
}

function routeShapes() {
  const shapes = new Set();
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name === "page.tsx" || name === "page.ts") {
        shapes.add(full.replace(/^src\/app/, "").replace(/\/page\.tsx?$/, "") || "/");
      }
    }
  };
  walk("src/app");
  return [...shapes];
}

const NON_PUBLIC = [/^\/admin(\/|$)/, /^\/api(\/|$)/, /^\/_next\//, /^\/_not-found$/, /^\/admin\//];

function normalize(path) {
  if (!path.startsWith("/")) path = "/" + path;
  return path;
}

async function walkOne(path) {
  const url = BASE + path;
  const started = Date.now();
  let res;
  try {
    res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { "user-agent": "zikr-dead-database-walk/1.0", accept: "text/html" },
    });
  } catch (err) {
    const timedOut = err.name === "TimeoutError" || /aborted/i.test(err.message);
    return {
      path,
      status: 0,
      group: "fails",
      detail: timedOut ? `timed out after ${REQUEST_TIMEOUT_MS / 1000}s` : `request failed: ${err.message}`,
      ms: Date.now() - started,
    };
  }
  const status = res.status;
  const location = res.headers.get("location") || null;
  let body = "";
  try {
    body = await res.text();
  } catch (err) {
    return { path, status, group: "fails", detail: `body read failed: ${err.message}`, ms: Date.now() - started };
  }
  const ms = Date.now() - started;

  if (isEdgeBody(body)) {
    return { path, status, group: "edge", detail: "Cloudflare interstitial body", ms };
  }
  if (status >= 300 && status < 400) {
    return { path, status, group: "serves", detail: `redirect -> ${location || "(no location)"}`, ms, redirect: location };
  }
  if (status < 200 || status >= 300) {
    const text = visibleText(body);
    return {
      path,
      status,
      group: "fails",
      detail: `HTTP ${status}; page says: "${text.slice(0, 160)}"`,
      ms,
      letters: letterCount(text),
    };
  }
  const text = visibleText(body);
  const letters = letterCount(text);
  const wording = errorWording(text);
  const sample = text.slice(0, 140);
  if (letters < 50) {
    return { path, status, group: "fails", detail: `200 with no main-region text (${letters} letters)`, ms, letters, sample };
  }
  if (wording || letters < REAL_TEXT_LETTERS) {
    return {
      path,
      status,
      group: "degraded",
      detail: wording ? `page says "${wording}" (${letters} letters)` : `thin main region (${letters} letters)`,
      ms,
      letters,
      sample,
    };
  }
  return { path, status, group: "serves", detail: `${letters} letters`, ms, letters, sample };
}

async function main() {
  const { routes, source } = readPrerenderRoutes();
  const sitemap = await readSitemapUrls();
  const shapes = routeShapes();

  const all = new Set();
  for (const r of routes) all.add(normalize(r));
  for (const u of sitemap.urls) all.add(normalize(u));

  const paths = [...all].filter((p) => !NON_PUBLIC.some((re) => re.test(p))).sort();

  console.log(`[enumerate] prerender manifest: ${source || "NOT FOUND"} (${routes.length} routes)`);
  for (const line of sitemap.seen) console.log(`[enumerate] sitemap ${line}`);
  console.log(`[enumerate] route shapes in src/app: ${shapes.length}`);
  console.log(`[enumerate] URLs to walk: ${paths.length}`);

  if (paths.length === 0) {
    const msg =
      "NO URLS ENUMERATED. The prerender manifest was not found and the sitemap returned nothing, " +
      "so this job checked nothing. That is a red result, not a pass.";
    console.error(msg);
    writeFileSync(OUT_JSON, JSON.stringify({ base: BASE, error: msg, enumerated: 0 }, null, 2));
    writeFileSync(OUT_MD, `# Public routes on a dead database\n\n**RED: ${msg}**\n`);
    process.exit(1);
  }

  const results = [];
  const concurrency = 8;
  for (let i = 0; i < paths.length; i += concurrency) {
    const batch = paths.slice(i, i + concurrency);
    results.push(...(await Promise.all(batch.map(walkOne))));
  }

  const groups = { serves: [], degraded: [], fails: [], edge: [] };
  for (const r of results) groups[r.group].push(r);

  const coveredShapes = new Set();
  for (const r of results) {
    const segs = r.path.split("/").filter(Boolean);
    for (const s of shapes) {
      const parts = s.split("/").filter(Boolean);
      if (parts.length !== segs.length) continue;
      const ok = parts.every((p, idx) => p.startsWith("[") || p === segs[idx]);
      if (ok) coveredShapes.add(s);
    }
  }
  const uncovered = shapes.filter((s) => !coveredShapes.has(s));

  const payload = {
    base: BASE,
    generatedAt: new Date().toISOString(),
    enumeratedFrom: { prerenderManifest: source, sitemap: sitemap.seen, routeShapes: shapes.length },
    counts: {
      total: results.length,
      serves: groups.serves.length,
      degraded: groups.degraded.length,
      fails: groups.fails.length,
      edge: groups.edge.length,
      shapesCovered: coveredShapes.size,
      shapesUncovered: uncovered.length,
    },
    groups,
    uncoveredShapes: uncovered,
  };
  writeFileSync(OUT_JSON, JSON.stringify(payload, null, 2));

  const md = [];
  md.push("# Public routes on a dead database", "");
  md.push(`- base: ${BASE}`);
  md.push(`- enumerated from: ${source || "no prerender manifest"} + sitemap (${sitemap.seen.join("; ")})`);
  md.push(`- route shapes in src/app: ${shapes.length}, reached by this walk: ${coveredShapes.size}`);
  md.push(
    `- **total ${results.length}: serves ${groups.serves.length}, degraded ${groups.degraded.length}, fails ${groups.fails.length}, edge ${groups.edge.length}**`,
  );
  md.push("", "## Fails", "");
  if (!groups.fails.length) md.push("_none_");
  for (const r of groups.fails) md.push(`- \`${r.path}\` ${r.status} - ${r.detail}`);
  md.push("", "## Degraded", "");
  if (!groups.degraded.length) md.push("_none_");
  for (const r of groups.degraded) md.push(`- \`${r.path}\` ${r.status} - ${r.detail}${r.sample ? `: "${r.sample}"` : ""}`);
  md.push("", "## Edge interstitials (neither pass nor fail; the walk measured nothing)", "");
  if (!groups.edge.length) md.push("_none_");
  for (const r of groups.edge) md.push(`- \`${r.path}\` ${r.status} - ${r.detail}`);
  md.push("", "## Serves", "");
  for (const r of groups.serves) md.push(`- \`${r.path}\` ${r.status} - ${r.detail}`);
  if (uncovered.length) {
    md.push("", "## Route shapes no URL reached", "");
    for (const s of uncovered) md.push(`- \`${s}\``);
  }
  md.push("");
  writeFileSync(OUT_MD, md.join("\n"));

  console.log(md.join("\n"));

  const red = groups.fails.length > 0 || groups.edge.length > 0;
  console.log(
    `\n[result] ${results.length} walked: serves ${groups.serves.length}, degraded ${groups.degraded.length}, ` +
      `fails ${groups.fails.length}, edge ${groups.edge.length} -> ${red ? "RED" : "GREEN"}`,
  );
  process.exit(red ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
