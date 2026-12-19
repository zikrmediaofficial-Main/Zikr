#!/usr/bin/env node
/**
 * Per-route error rates for the public site, so a regression is a number and not a suspicion.
 *
 * On 2026-12-11 the site served 15,508 requests that were not our own inspection traffic and
 * failed 0.64 percent of them: 19 with 500, 18 with 499, 16 with 503 and 46 rate limited with
 * 429. The failures were spread across dynamic detail routes (/kids/*, /prophets/*, /quran/*),
 * which is a rendering-cost problem rather than one bad endpoint, and nothing measured it per
 * route until this script.
 *
 * It reads the zone's own request analytics, groups by path and edge status, excludes our
 * inspection addresses, and prints the worst routes by failure rate. With --max-rate it exits
 * non-zero when any route is worse, which is what makes it a guard rather than a report.
 */
const TOKEN = process.env.CLOUDFLARE_API_TOKEN ?? "";
const ZONE = process.env.CLOUDFLARE_ZONE_ID ?? "";
const HOURS = Number(process.env.ERROR_WINDOW_HOURS ?? "24");
const MAX_RATE = Number(process.env.ERROR_MAX_RATE ?? "0");
const MIN_REQUESTS = Number(process.env.ERROR_MIN_REQUESTS ?? "20");
// Our own inspection traffic, named rather than inferred: the cloud browsers egress and the
// sandbox. Counting it made a 1-in-12 failure rate look like a visitor problem when a visitor
// saw 1 in 156.
// 172.149.48.196 and 2a06:98c0:3600::103 are the warm's and the headless checks' current egress;
// on 2026-12-18 they carried 2,764 504s between them, which is most of what the report was calling
// a reader-facing failure rate. An address list goes stale silently, which is why the user-agent
// exclusion below exists as well.
const OWN_ADDRESSES = (process.env.ERROR_OWN_ADDRESSES ?? "48.46.83.241,18.236.242.196,172.149.48.196,2a06:98c0:3600::103")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const FAILURE_STATUSES = [499, 500, 502, 503, 504, 429];

// Ours by user agent, whatever address it comes from. The warm announces itself, so the report can
// subtract it without knowing where it ran - and a warm that loses thousands of pages to 504s is a
// finding about the pages, not about the readers.
const OWN_AGENT = /^zikr-warm\//i;

// Not every row the zone counts is a reader's request. The Worker's own cache lookups are logged
// as edgeWorkerCacheAPI rows with no user agent, and they are where the 504s are: on 2026-12-19
// between 09:38Z and 10:11Z all 359 of the zone's 504s were that source. The user-agent exclusion
// above cannot catch them, because the row that fails is the internal call, not the warm's own
// request. So the count is restricted to reader requests, and the exclusion is named in one place.
import { isReaderRequest } from "./lib/reader-request.mjs";

// The live classification pass lives in its own module: this file queries the analytics at
// import time, so nothing can load it in a test.
import { classifyLive } from "./lib/edge-resource-kill.mjs";

const since = new Date(Date.now() - HOURS * 3600_000).toISOString();
const buildQuery = (ownOnly) => `query($zone: String!, $since: Time!, $own: [String!]!) {
  viewer { zones(filter: { zoneTag: $zone }) {
    httpRequestsAdaptiveGroups(limit: 2000, filter: { datetime_geq: $since${ownOnly ? ", clientIP_in: $own" : ""} }, orderBy: [count_DESC]) {
      count
      dimensions { clientRequestPath edgeResponseStatus userAgent requestSource }
    }
  } }
}`;

async function fetchGroups(ownOnly) {
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: buildQuery(ownOnly), variables: { zone: ZONE, since, own: OWN_ADDRESSES } }),
  });
  const payload = await response.json();
  if (payload.errors) {
    console.error("[error-rate] analytics query failed:", JSON.stringify(payload.errors).slice(0, 300));
    process.exit(2);
  }
  return payload.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups ?? [];
}

// Our traffic is subtracted rather than filtered out, because a request we made is still a
// request the zone counted; what we want is what a visitor experienced.
const ours = await fetchGroups(true);
const groups = await fetchGroups(false);

const byPath = new Map();
for (const group of groups) {
  if (!isReaderRequest(group.dimensions)) continue;
  if (OWN_AGENT.test(group.dimensions.userAgent ?? "")) continue;
  const path = group.dimensions.clientRequestPath ?? "?";
  const status = Number(group.dimensions.edgeResponseStatus);
  const entry = byPath.get(path) ?? { path, total: 0, failed: 0, byStatus: {} };
  entry.total += group.count;
  if (FAILURE_STATUSES.includes(status)) {
    entry.failed += group.count;
    entry.byStatus[status] = (entry.byStatus[status] ?? 0) + group.count;
  }
  byPath.set(path, entry);
}

for (const group of ours) {
  if (!isReaderRequest(group.dimensions)) continue;
  const path = group.dimensions.clientRequestPath ?? "?";
  const status = Number(group.dimensions.edgeResponseStatus);
  const entry = byPath.get(path);
  if (!entry) continue;
  entry.total = Math.max(0, entry.total - group.count);
  if (FAILURE_STATUSES.includes(status)) {
    entry.failed = Math.max(0, entry.failed - group.count);
    entry.byStatus[status] = Math.max(0, (entry.byStatus[status] ?? 0) - group.count);
  }
}

const rows = [...byPath.values()]
  .filter((entry) => entry.total >= MIN_REQUESTS)
  .map((entry) => ({ ...entry, rate: entry.failed / entry.total }))
  .sort((a, b) => b.rate - a.rate || b.failed - a.failed);

const totals = [...byPath.values()].reduce(
  (acc, entry) => ({ total: acc.total + entry.total, failed: acc.failed + entry.failed }),
  { total: 0, failed: 0 },
);

console.log(`[error-rate] window ${HOURS}h, ${totals.total} requests, ${totals.failed} failed (${(100 * (totals.failed / Math.max(1, totals.total))).toFixed(2)}%)`);
console.log(`[error-rate] our inspection addresses are excluded upstream: ${OWN_ADDRESSES.join(", ")}`);
console.log("[error-rate] internal requests are not counted: only requestSource=eyeball rows are judged, so the Worker's own cache 504s cannot be read as route failures");
for (const row of rows.slice(0, 15)) {
  if (row.failed === 0) continue;
  const statuses = Object.entries(row.byStatus).map(([status, count]) => `${status}x${count}`).join(" ");
  console.log(`  ${(row.rate * 100).toFixed(2)}%  ${row.failed}/${row.total}  ${row.path}  ${statuses}`);
}

// Name the cause before the verdict: a 1102 is a CPU kill on a page that should render, which
// is a different job from an origin answering 503, and the percentage cannot tell them apart.
const suspect = rows
  .filter((row) => (row.byStatus[502] ?? 0) + (row.byStatus[503] ?? 0) + (row.byStatus[504] ?? 0) > 0)
  .slice(0, 12)
  .map((row) => row.path);
const resourceKills = suspect.length > 0 ? await classifyLive(suspect) : [];
if (resourceKills.length > 0) {
  console.error(`[error-rate] 1102: ${resourceKills.length} route(s) answered Cloudflare's "Worker exceeded resource limits" to a live request:`);
  for (const kill of resourceKills) console.error(`  1102  ${kill.path}  (live status ${kill.status})`);
}

const breaches = rows.filter((row) => row.rate > MAX_RATE);
if (MAX_RATE > 0 && breaches.length > 0) {
  console.error(`[error-rate] FAILED: ${breaches.length} route(s) above ${(MAX_RATE * 100).toFixed(2)}% failures`);
  for (const row of breaches.slice(0, 20)) console.error(`  ${(row.rate * 100).toFixed(2)}%  ${row.path}`);
  process.exit(1);
}
// A named 1102 fails the run on its own, even when no route crosses the percentage: one reader
// on a grey Cloudflare page is a defect whatever the rate says.
if (resourceKills.length > 0) {
  console.error(`[error-rate] FAILED: ${resourceKills.length} route(s) served Cloudflare 1102 to a live request`);
  process.exit(1);
}
if (MAX_RATE > 0) {
  console.log(`[error-rate] ok: no route above ${(MAX_RATE * 100).toFixed(2)}% failures`);
} else {
  // No threshold was set, so this run judged nothing. It must not say "ok": on 2026-12-18 it printed
  // "ok: no route above 0.00% failures" underneath a table whose top fifteen rows were all 100%
  // failing, which is the sentence that makes a reader stop looking.
  const failing = rows.filter((row) => row.rate > 0).length;
  console.log(
    `[error-rate] no threshold set (ERROR_MAX_RATE), so nothing was judged: ${failing} route(s) above 0% failures in this window, listed above.`,
  );
}
