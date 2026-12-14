import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANALYTICS_ROW_LIMITS, isTruncated, partialSources } from "../../src/features/admin/services/analytics-completeness";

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
const svc = readFileSync("src/features/admin/services/analytics.ts", "utf8");
for (const [name, limit] of [["admin_page_views", 500], ["admin_audit_events", 500], ["video_generation_requests", 1000]] as const) {
  const re = new RegExp(`${name}[^\`]*?limit=${limit}`, "s");
  assert.ok(re.test(svc), `${name} query limit must match ANALYTICS_ROW_LIMITS (${limit})`);
}
assert.ok(svc.includes("partialSources(") && svc.includes("generatedAt"));

// Review finding P2: a failed revenue read on the OMNIS growth page used to fall
// back to an empty list, which reads as "no revenue recorded" instead of an error.
const growthPage = readFileSync("src/app/(ar)/admin/analytics/sections/growth.tsx", "utf8");
assert.match(growthPage, /let revenueError: string \| null = null;/, "the revenue read must track its own failure state");
assert.match(growthPage, /تعذرت قراءة الإيرادات المحفوظة/, "the page must say the revenue numbers are unknown, not zero");
assert.ok(growthPage.includes('{revenueError ? <p role="alert"'), "the revenue failure must be rendered to the admin");
assert.ok(svc.includes("sampleTotals"), "Analytics must expose exact totals for sampled sources");
assert.ok(svc.includes('safeFilteredCount("admin_page_views"'), "Page views must get an exact filtered count");
assert.ok(svc.includes('safeFilteredCount("admin_audit_events"'), "Audit events must get an exact filtered count");
assert.ok(svc.includes('safeFilteredCount("video_generation_requests"'), "Video requests must get an exact filtered count");
const server = readFileSync("src/lib/supabase/server.ts", "utf8");
assert.ok(server.includes('"eq" | "gte" | "notNull"'), "Admin count helper must support gte/notNull filters");
assert.ok(server.includes('"not.is.null"'), "Admin count helper must emit the notNull PostgREST filter");
const dashboard = readFileSync("src/app/(ar)/admin/analytics/analytics-dashboard.tsx", "utf8");
assert.ok(dashboard.includes("data.sampleTotals.pageViews"), "Dashboard must render the exact page-view total");
assert.ok(dashboard.includes("الإجمالي الدقيق للفترة"), "Dashboard must label the exact totals for the period");
console.log("Admin analytics completeness contracts passed.");
