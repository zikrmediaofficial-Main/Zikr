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
const OWN_ADDRESSES = (process.env.ERROR_OWN_ADDRESSES ?? "48.46.83.241,18.236.242.196")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const FAILURE_STATUSES = [499, 500, 502, 503, 504, 429];

if (!TOKEN || !ZONE) {
  console.error("[error-rate] CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID are required");
  process.exit(2);
}

const since = new Date(Date.now() - HOURS * 3600_000).toISOString();
const buildQuery = (ownOnly) => `query($zone: String!, $since: Time!, $own: [String!]!) {
  viewer { zones(filter: { zoneTag: $zone }) {
    httpRequestsAdaptiveGroups(limit: 2000, filter: { datetime_geq: $since${ownOnly ? ", clientIP_in: $own" : ""} }, orderBy: [count_DESC]) {
      count
      dimensions { clientRequestPath edgeResponseStatus }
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
for (const row of rows.slice(0, 15)) {
  if (row.failed === 0) continue;
  const statuses = Object.entries(row.byStatus).map(([status, count]) => `${status}x${count}`).join(" ");
  console.log(`  ${(row.rate * 100).toFixed(2)}%  ${row.failed}/${row.total}  ${row.path}  ${statuses}`);
}

const breaches = rows.filter((row) => row.rate > MAX_RATE);
if (MAX_RATE > 0 && breaches.length > 0) {
  console.error(`[error-rate] FAILED: ${breaches.length} route(s) above ${(MAX_RATE * 100).toFixed(2)}% failures`);
  for (const row of breaches.slice(0, 20)) console.error(`  ${(row.rate * 100).toFixed(2)}%  ${row.path}`);
  process.exit(1);
}
console.log(`[error-rate] ok: no route above ${(MAX_RATE * 100).toFixed(2)}% failures`);
