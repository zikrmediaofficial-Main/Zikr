#!/usr/bin/env node
/**
 * What a deploy will cost in Worker invocations, stated before it ships.
 *
 * A prerendered page is served as an asset and costs nothing per view. A page that is dynamic
 * costs one invocation per request. That single difference is the whole distance between a site
 * that fits the free tier and one that does not, so the estimate is a count of pages by class,
 * not a feeling.
 *
 *   node scripts/deploy-cost-estimate.mjs            # the estimate, and the cut list
 *   node scripts/deploy-cost-estimate.mjs --json     # the same, machine-readable
 *   node scripts/deploy-cost-estimate.mjs --summary  # also append to $GITHUB_STEP_SUMMARY
 *
 * A page is force-dynamic when it says so. It is dynamic by need when it reads cookies, headers,
 * searchParams or the session. The cut list is force-dynamic pages that do none of those: they
 * are dynamic by habit, and each one is an invocation per view that buys nothing.
 */
import { readdirSync, readFileSync, statSync, appendFileSync } from "node:fs";
import { join, relative } from "node:path";

const APP = "src/app";
const argv = process.argv.slice(2);
const JSON_OUT = argv.includes("--json");
const SUMMARY = argv.includes("--summary");
const BASELINE_PER_VIEW = Number(process.env.COST_BASELINE_PER_VIEW ?? "3.3");

const DYNAMIC_APIS = [
  ["cookies", /\bcookies\s*\(/],
  ["headers", /\bheaders\s*\(/],
  ["searchParams", /\bsearchParams\b/],
  ["session", /\b(getUser|getSession|auth\s*\(|createServerClient|createClient)\b/],
  ["noStore", /\bunstable_noStore\b|\bnoStore\s*\(/],
];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

const files = walk(APP).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"));
const pages = files.filter((f) => /\/(page|route)\.(tsx|ts)$/.test(f));

const routeOf = (file) => {
  const rel = relative(APP, file).replace(/\/(page|route)\.(tsx|ts)$/, "");
  const segments = rel.split("/").filter((s) => s && !s.startsWith("(") && !s.startsWith("@"));
  return "/" + segments.join("/");
};

const rows = [];
for (const file of pages) {
  const source = readFileSync(file, "utf8");
  const forced = /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/.test(source);
  const forcedStatic = /export\s+const\s+dynamic\s*=\s*["']force-(static|error)["']/.test(source);
  const revalidate = /export\s+const\s+revalidate\s*=/.test(source);
  const needs = DYNAMIC_APIS.filter(([, re]) => re.test(source)).map(([name]) => name);
  const kind = forced ? "force-dynamic" : forcedStatic ? "prerendered" : needs.length ? "dynamic-by-need" : revalidate ? "revalidated" : "prerendered";
  rows.push({ route: routeOf(file), file, kind, needs, forced });
}

// The cost that matters is what a visitor's page view costs. Admin pages are behind the operator
// session and API routes are called by the app, not by a reader, so they are counted and reported
// but they do not enter the per-view figure: mixing them in would flatter a site that is slow for
// readers by averaging it with pages almost nobody opens.
const isPublic = (route) => !route.startsWith("/admin") && !route.startsWith("/api");
const publicRows = rows.filter((r) => isPublic(r.route));
const count = (kind, set = rows) => set.filter((r) => r.kind === kind).length;
const dynamicRows = publicRows.filter((r) => r.kind === "force-dynamic" || r.kind === "dynamic-by-need");
const cutList = publicRows.filter((r) => r.forced && r.needs.length === 0);
const adminCutList = rows.filter((r) => !isPublic(r.route) && r.forced && r.needs.length === 0);
const share = publicRows.length ? dynamicRows.length / publicRows.length : 1;

// One invocation per view for a dynamic page, none for a prerendered one, so the cost of a
// thousand page views spread evenly across the site is a thousand times the dynamic share.
const perThousand = Math.round(1000 * share);
const perView = Number((perThousand / 1000).toFixed(2));

const report = {
  pages: pages.length,
  publicPages: publicRows.length,
  adminPages: rows.length - publicRows.length,
  prerendered: count("prerendered", publicRows),
  revalidated: count("revalidated", publicRows),
  forceDynamic: count("force-dynamic", publicRows),
  dynamicByNeed: count("dynamic-by-need", publicRows),
  adminForceDynamic: adminCutList.length,
  cutList: cutList.map((r) => r.route).sort(),
  expectedInvocationsPerThousandViews: perThousand,
  expectedInvocationsPerView: perView,
  measuredBaselinePerView: BASELINE_PER_VIEW,
  versusBaseline: Number((perView / BASELINE_PER_VIEW).toFixed(2)),
};

if (JSON_OUT) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`pages: ${report.pages}`);
  console.log(`  prerendered         ${report.prerendered}`);
  console.log(`  revalidated         ${report.revalidated}`);
  console.log(`  dynamic by need     ${report.dynamicByNeed}`);
  console.log(`  force-dynamic       ${report.forceDynamic}`);
  console.log(`expected invocations per 1,000 page views: ${perThousand} (${perView} per view)`);
  console.log(`measured baseline: ${BASELINE_PER_VIEW} per view, so this build is ${report.versusBaseline}x it`);
  console.log(`cut list: ${cutList.length} force-dynamic pages that read no cookies, headers, searchParams or session`);
  for (const row of cutList) console.log(`  ${row.route}   ${row.file}`);
}

if (SUMMARY && process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      "### Deploy cost estimate",
      "",
      `| class | pages |`,
      `| --- | --- |`,
      `| prerendered | ${report.prerendered} |`,
      `| revalidated | ${report.revalidated} |`,
      `| dynamic by need | ${report.dynamicByNeed} |`,
      `| force-dynamic | ${report.forceDynamic} |`,
      "",
      `**expected ${perThousand} Worker invocations per 1,000 page views** (${perView} per view), against a measured baseline of ${BASELINE_PER_VIEW} per view.`,
      `Cut list: ${cutList.length} force-dynamic pages with no dynamic dependency.`,
      "",
    ].join("\n"),
  );
}
