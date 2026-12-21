import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments, stripSqlComments } from "../lib/source-code.mjs";
import { ANALYTICS_ROW_LIMITS, isTruncated, partialSources, periodTotalFromBuckets } from "../../src/features/admin/services/analytics-completeness";

assert.equal(isTruncated(499, 500), false);
assert.equal(isTruncated(500, 500), true);
const none = { ok: true, count: 10 };
assert.deepEqual(partialSources({ pageViews: none, auditEvents: none, videoRequests: none }), []);
assert.deepEqual(
  partialSources({ pageViews: { ok: true, count: ANALYTICS_ROW_LIMITS.pageViews }, auditEvents: none, videoRequests: { ok: true, count: 1000 } }),
  ["زيارات لوحة التحكم", "أداء القوالب البصرية"],
);
assert.deepEqual(
  partialSources({ pageViews: { ok: false, count: 500 }, auditEvents: none, videoRequests: none }),
  [],
  "failed sources are reported as unavailable, not partial",
);
const svc = stripComments(stripComments(readFileSync("src/features/admin/services/analytics.ts", "utf8")));
for (const [name, limit] of [["admin_page_views", 500], ["admin_audit_events", 500], ["video_generation_requests", 1000]] as const) {
  const re = new RegExp(`${name}[^\`]*?limit=${limit}`, "s");
  assert.ok(re.test(svc), `${name} query limit must match ANALYTICS_ROW_LIMITS (${limit})`);
}
assert.ok(svc.includes("partialSources(") && svc.includes("generatedAt"));

// Review finding P2: a failed revenue read on the OMNIS growth page used to fall
// back to an empty list, which reads as "no revenue recorded" instead of an error.
const growthPage = stripComments(stripComments(readFileSync("src/app/(ar)/admin/analytics/sections/growth.tsx", "utf8")));
assert.match(growthPage, /let revenueError: string \| null = null;/, "the revenue read must track its own failure state");
assert.match(growthPage, /تعذرت قراءة الإيرادات المحفوظة/, "the page must say the revenue numbers are unknown, not zero");
assert.ok(growthPage.includes('{revenueError ? <p role="alert"'), "the revenue failure must be rendered to the admin");
assert.ok(svc.includes("sampleTotals"), "Analytics must expose exact totals for sampled sources");
assert.ok(svc.includes('safeFilteredCount("admin_page_views"'), "Page views must get an exact filtered count");
assert.ok(svc.includes('safeFilteredCount("admin_audit_events"'), "Audit events must get an exact filtered count");
assert.ok(svc.includes('safeFilteredCount("video_generation_requests"'), "Video requests must get an exact filtered count");
const server = stripComments(stripComments(readFileSync("src/lib/supabase/server.ts", "utf8")));
assert.ok(server.includes('"eq" | "gte" | "notNull"'), "Admin count helper must support gte/notNull filters");
assert.ok(server.includes('"not.is.null"'), "Admin count helper must emit the notNull PostgREST filter");
const dashboard = stripComments(stripComments(readFileSync("src/app/(ar)/admin/analytics/analytics-dashboard.tsx", "utf8")));
assert.ok(dashboard.includes("data.sampleTotals.pageViews"), "Dashboard must render the exact page-view total");
assert.ok(dashboard.includes("الإجمالي الدقيق للفترة"), "Dashboard must label the exact totals for the period");

// A sample printed as a total was the defect on this page: the visits tile showed
// the 500-row sample while the banner named the real count. The tile now reads the
// count-only total, and a failed count read must look like a floor, not a total.
assert.ok(
  svc.includes("dashboardVisitsTotal: exactPageViewTotal ?? (viewsRes.ok ? pageViewsTotal : null)"),
  "the page-view tile value must come from a count-only read, never from the sampled rows",
);
assert.ok(svc.includes("truncated: {"), "truncation must be exposed as flags so the tiles can label a floor");
assert.ok(
  dashboard.includes("data.dashboardVisitsTotal"),
  "the visits tile must prefer the exact total",
);
assert.match(
  dashboard,
  /displayValue:\s*\n\s*!visitsAreExact && data\.dashboardVisits !== null \? floorMark\(data\.dashboardVisits\)/,
  "a failed count read must print the sample as a floor in the value's own line",
);
assert.ok(
  dashboard.includes("const floorMark = (value: number) => `\\u2066${format(value)}+\\u2069`"),
  "the floor mark must be digits then +, wrapped in isolates so RTL cannot move the sign in front",
);
assert.ok(dashboard.includes("تعذر قراءة الإجمالي"), "the fallback must say the total could not be read");
assert.ok(
  dashboard.includes('tone: visitsAreExact ? "info" : "warning"'),
  "the fallback must not be toned like the exact total",
);
assert.ok(
  svc.includes("publishedArticlesCount") && dashboard.includes("لا توجد مشاهدات مسجلة لمقال منشور"),
  "an empty article list must say whether there are no published articles or no views, not guess",
);
assert.ok(
  dashboard.includes("auditSampleIsTruncated") && dashboard.includes('tone: auditSampleIsTruncated ? "warning" : "positive"'),
  "the active-users tile is a sample too: it must print a floor when its sample is truncated",
);
console.log("Admin analytics completeness contracts passed.");

// A histogram of a sample sums to the sample, and no label fixes that. Both blocks
// that used to do it now read an exact aggregate, and both say which one they read.
const aggregates = stripSqlComments(readFileSync("supabase/migrations/20261217080000_analytics_exact_aggregates.sql", "utf8"));
assert.match(aggregates, /create or replace function public\.admin_page_views_daily/, "daily page-view counts must come from the database");
assert.match(aggregates, /create or replace function public\.video_generation_scene_totals/, "per-scene totals must come from the database");
assert.match(
  aggregates,
  /revoke all on function public\.admin_page_views_daily\(timestamptz, integer\) from public, anon, authenticated/,
  "the aggregate must not be callable by a client role",
);
assert.match(
  aggregates,
  /revoke all on function public\.video_generation_scene_totals\(\) from public, anon, authenticated/,
  "the scene aggregate must not be callable by a client role",
);
assert.match(aggregates, /grant execute on function public\.admin_page_views_daily\(timestamptz, integer\) to service_role/, "service_role executes the daily aggregate");
assert.match(aggregates, /grant execute on function public\.video_generation_scene_totals\(\) to service_role/, "service_role executes the scene aggregate");

assert.match(svc, /rpc\("admin_page_views_daily"/, "the service must call the daily aggregate");
assert.match(svc, /rpc\("video_generation_scene_totals"/, "the service must call the scene aggregate");
assert.match(svc, /activitySource: exactBuckets \? "exact" : "sample"/, "the payload must say whether the bars are exact or a sample");
assert.match(svc, /templateTotalsSource: exactScenes \? "exact" : "sample"/, "the payload must say whether the scene totals are exact or a sample");
assert.match(dashboard, /data\.activitySource === "exact"/, "the bars must say which one they are");
assert.match(dashboard, /data\.templateTotalsSource === "exact"/, "the template table must say which one it is");

// Found on the live page after #843 deployed, 17 Dec 08:49 UTC: the tile read
// «الإجمالي الدقيق للفترة 1,370» while the warning above it still said the
// dashboard visits were a floor because the query hit its row limit. The sample
// still feeds the chart's shape, so it is still truncated - but its total is no
// longer what the page shows, and a warning beside an exact number is the page
// contradicting itself.
const fullSample = { ok: true, count: ANALYTICS_ROW_LIMITS.pageViews };
assert.deepEqual(
  partialSources({ pageViews: fullSample, auditEvents: none, videoRequests: { ok: true, count: 1000 }, exact: { pageViews: true, videoRequests: true } }),
  [],
  "an exact total must not be called a floor because its sample was truncated",
);
assert.deepEqual(
  partialSources({ pageViews: fullSample, auditEvents: { ok: true, count: ANALYTICS_ROW_LIMITS.auditEvents }, videoRequests: none, exact: { pageViews: true } }),
  ["نشاط الإدارة"],
  "sources still read from a sample must still warn, exactness elsewhere does not silence them",
);
assert.deepEqual(
  partialSources({ pageViews: fullSample, auditEvents: none, videoRequests: { ok: true, count: 1000 }, exact: { pageViews: true } }),
  ["أداء القوالب البصرية"],
  "page views exact but template counts sampled: only the sampled one warns",
);
const analyticsService = stripComments(stripComments(readFileSync("src/features/admin/services/analytics.ts", "utf8")));
assert.match(
  analyticsService,
  /exact:\s*\{\s*pageViews:\s*Boolean\(exactBuckets\),\s*videoRequests:\s*Boolean\(exactScenes\)\s*\}/,
  "the service must pass both exact flags into partialSources, or the stale warning comes back",
);
console.log("Analytics partial-source exactness contracts passed.");

// 18 Dec 2026, 05:44 UTC: the live tile read 1,675 while the bars under it summed
// to 1,676. Both numbers were exact; they came from two counts over the same
// predicate taken at two instants, and one page view landed in between. The tile
// now takes its total from the buckets it draws.
const buckets = new Map<number, number>([[0, 275], [86_400_000, 540], [172_800_000, 21]]);
assert.equal(periodTotalFromBuckets(buckets), 836);
assert.equal(periodTotalFromBuckets(new Map()), 0, "an exact aggregate with no rows is zero, not unknown");
assert.equal(periodTotalFromBuckets(null), null, "no aggregate means fall back to the count query");
const svcExact = stripComments(stripComments(readFileSync("src/features/admin/services/analytics.ts", "utf8")));
assert.match(svcExact, /const exactPageViewTotal = periodTotalFromBuckets\(exactBuckets\)/, "the tile total must come from the bars' own aggregate");
assert.match(svcExact, /dashboardVisitsTotal: exactPageViewTotal \?\?/, "the tile must prefer the aggregate and fall back to the count only when it is absent");
console.log("Analytics tile/bars agreement contracts passed.");
