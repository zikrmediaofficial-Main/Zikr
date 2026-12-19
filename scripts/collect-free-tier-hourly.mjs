#!/usr/bin/env node
/**
 * The hourly shape of the Worker's exceededResources count, for the last few UTC days.
 *
 * The daily collector reads ONE window - the previous UTC day - so its number cannot move inside a
 * day, and two readings an hour apart say nothing about whether errors are still happening. That is
 * how a closed window read twice nearly became "the errors stopped at 18:00" on 2026-12-18.
 *
 * This asks the same dataset one hour at a time, so the answer is a curve rather than a total: the
 * hour a count flattens is a cause, an hour that wanders is traffic.
 *
 *   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/collect-free-tier-hourly.mjs [--days 3]
 *
 * Read-only. One request per hour bucket, 24 per day, capped at 7 days.
 */
const args = process.argv.slice(2);
const daysIndex = args.indexOf("--days");
const days = Math.max(1, Math.min(7, Number(daysIndex > -1 ? args[daysIndex + 1] : 3) || 3));

const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
if (!token || !accountId) {
  console.error("collect-free-tier-hourly: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are both required.");
  process.exit(2);
}

const QUERY = `query($account:String!,$since:Time!,$until:Time!){
  viewer{ accounts(filter:{accountTag:$account}){
    byStatus: workersInvocationsAdaptive(limit:100, filter:{datetime_geq:$since, datetime_leq:$until}) {
      dimensions { scriptName status }
      sum { requests }
    }
  } }
}`;

async function hourBucket(since, until) {
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: QUERY, variables: { account: accountId, since, until } }),
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.errors) {
    throw new Error(`Cloudflare GraphQL ${response.status}: ${JSON.stringify(body.errors ?? body).slice(0, 200)}`);
  }
  const groups = body.data?.viewer?.accounts?.[0]?.byStatus ?? [];
  let requests = 0;
  let exceeded = 0;
  const scripts = new Map();
  for (const group of groups) {
    const count = group.sum?.requests ?? 0;
    requests += count;
    if (group.dimensions?.status === "exceededResources") {
      exceeded += count;
      const name = group.dimensions?.scriptName ?? "(unknown)";
      scripts.set(name, (scripts.get(name) ?? 0) + count);
    }
  }
  const top = [...scripts.entries()].sort((a, b) => b[1] - a[1])[0];
  return { requests, exceeded, topScript: top ? top[0] : "" };
}

function hourFloor(date) {
  return new Date(Math.floor(date.getTime() / 3_600_000) * 3_600_000);
}

const now = new Date();
const end = hourFloor(now);
const start = new Date(end.getTime() - (days * 24 - 1) * 3_600_000);

const rows = [];
for (let cursor = start; cursor <= end; cursor = new Date(cursor.getTime() + 3_600_000)) {
  const until = new Date(cursor.getTime() + 3_600_000);
  try {
    const bucket = await hourBucket(cursor.toISOString(), until.toISOString());
    rows.push({ hour: cursor.toISOString().slice(0, 13) + ":00Z", ...bucket });
  } catch (error) {
    rows.push({ hour: cursor.toISOString().slice(0, 13) + ":00Z", requests: -1, exceeded: -1, topScript: String(error).slice(0, 60) });
  }
}

const pad = (value, width) => String(value).padStart(width);
console.log(`exceededResources per UTC hour, last ${days} day(s) — read ${now.toISOString()}`);
console.log("hour                 requests   exceededResources   busiest failing script");
for (const row of rows) {
  if (row.exceeded === 0 && row.requests === 0) continue;
  console.log(
    `${row.hour}  ${pad(row.requests < 0 ? "err" : row.requests, 8)}   ${pad(row.exceeded < 0 ? "err" : row.exceeded, 17)}   ${row.topScript}`,
  );
}
const total = rows.reduce((sum, row) => sum + Math.max(0, row.exceeded), 0);
const lastNonZero = [...rows].reverse().find((row) => row.exceeded > 0);
console.log(`total exceededResources in window: ${total}`);
console.log(`last hour with a non-zero count: ${lastNonZero ? `${lastNonZero.hour} (${lastNonZero.exceeded})` : "none"}`);
