#!/usr/bin/env node
/**
 * The periodic half of the resource gate: the numbers that cannot honestly be measured per pull
 * request, read from the providers' own counters.
 *
 * Why this is not in the pull-request gate: one pull request does not move a daily volume. A
 * per-PR figure for Supabase reads or Cloudflare requests would be an invented number, and an
 * estimate that is wrong in the optimistic direction is the exact failure the user asked to stop.
 * So the pull-request gate is right about the things it can measure per PR, and this file carries
 * the rest on a real clock, from the provider, with a stored snapshot to diff against.
 *
 * Sources, each independent and each optional:
 *   supabase    cumulative transaction and tuple counters from pg_stat_database, plus database
 *               size, diffed against the previous snapshot to give a real per-day volume.
 *   cloudflare  the zone's own request and byte totals for the last complete day.
 *   cloudinary  storage and bandwidth usage for the account.
 *
 * A missing credential prints `not measured` for that source and does not fail the run: a gate
 * that goes red because a secret is absent teaches people to ignore it. A source that is measured
 * and over its ceiling exits 1.
 *
 * Usage: node scripts/resource-usage.mjs [--snapshot scripts/resource-usage-latest.json]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const BUDGET = JSON.parse(readFileSync(new URL("./resource-budget.json", import.meta.url), "utf8")).usage;
const snapshotFlag = process.argv.indexOf("--snapshot");
const snapshotPath = snapshotFlag > -1 ? process.argv[snapshotFlag + 1] : "scripts/resource-usage-latest.json";
const previous = existsSync(snapshotPath) ? JSON.parse(readFileSync(snapshotPath, "utf8")) : null;

const result = { at: new Date().toISOString(), sources: {}, findings: [] };
const notMeasured = (name, why) => {
  result.sources[name] = { measured: false, why };
  console.log(`${name.padEnd(11)} not measured: ${why}`);
};

function supabase() {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) return notMeasured("supabase", "SUPABASE_DB_URL is not set");
  const sql = `select json_build_object(
    'databaseBytes', pg_database_size(current_database()),
    'xactCommit', (select xact_commit from pg_stat_database where datname = current_database()),
    'tupReturned', (select tup_returned from pg_stat_database where datname = current_database()),
    'tupFetched', (select tup_fetched from pg_stat_database where datname = current_database()),
    'tupInserted', (select tup_inserted from pg_stat_database where datname = current_database()),
    'tupUpdated', (select tup_updated from pg_stat_database where datname = current_database()),
    'tupDeleted', (select tup_deleted from pg_stat_database where datname = current_database())
  )::text`;
  let raw;
  try {
    raw = execFileSync("psql", [url, "-tAc", sql], { encoding: "utf8" }).trim();
  } catch (error) {
    return notMeasured("supabase", `psql failed: ${String(error.stderr ?? error.message).split("\n")[0]}`);
  }
  const now = JSON.parse(raw);
  const entry = { measured: true, ...now };
  if (previous?.sources?.supabase?.measured) {
    const then = previous.sources.supabase;
    const hours = Math.max(1, (Date.parse(result.at) - Date.parse(previous.at)) / 3_600_000);
    const perDay = (key) => Math.round(((now[key] - (then[key] ?? now[key])) / hours) * 24);
    entry.rowsReadPerDay = perDay("tupFetched") + perDay("tupReturned");
    entry.rowsWrittenPerDay = perDay("tupInserted") + perDay("tupUpdated") + perDay("tupDeleted");
    console.log(
      `supabase    rows read/day ${entry.rowsReadPerDay}, written/day ${entry.rowsWrittenPerDay}, db ${(now.databaseBytes / 1048576).toFixed(1)} MB, over ${hours.toFixed(1)} h`,
    );
    if (entry.rowsReadPerDay > BUDGET.supabaseRowsPerDay) {
      result.findings.push(`supabase: ${entry.rowsReadPerDay} rows read/day over ${BUDGET.supabaseRowsPerDay}`);
    }
  } else {
    console.log(`supabase    db ${(now.databaseBytes / 1048576).toFixed(1)} MB; first snapshot, volume needs a second run`);
  }
  result.sources.supabase = entry;
}

async function cloudflare() {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const zone = process.env.CLOUDFLARE_ZONE_ID;
  if (!token || !zone) {
    return notMeasured("cloudflare", "CLOUDFLARE_API_TOKEN or CLOUDFLARE_ZONE_ID is not set");
  }
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
  // One viewer per query: the GraphQL API allows a single viewer tag, so the zone's own daily
  // totals are asked for in their own document rather than merged with the account's.
  const query = `query($zone:String!,$since:Date!){
    viewer{ zones(filter:{zoneTag:$zone}){ httpRequests1dGroups(limit:3, filter:{date_geq:$since}, orderBy:[date_DESC]){
        dimensions{date} sum{requests cachedRequests bytes}
      } } }
  }`;
  const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables: { zone, since } }),
  });
  const body = await res.json();
  if (!res.ok || body.errors?.length) return notMeasured("cloudflare", JSON.stringify(body.errors ?? body).slice(0, 200));
  const zoneDays = body.data?.viewer?.zones?.[0]?.httpRequests1dGroups ?? [];
  const last = zoneDays[0];
  if (!last) return notMeasured("cloudflare", "no daily group returned");
  const requests = last.sum.requests;
  console.log(`cloudflare  ${requests} requests on ${last.dimensions.date}, ${last.sum.cachedRequests} cached`);
  result.sources.cloudflare = {
    measured: true,
    date: last.dimensions.date,
    requests,
    cached: last.sum.cachedRequests,
    bytes: last.sum.bytes,
  };
  // The zone's request total is context, not the metered number: static assets are free and
  // unlimited, so the allowance is spent on Worker invocations. Read those separately.
  const invocations = await workerInvocations(token, since);
  result.sources.cloudflare.zoneRequests = requests;
  result.sources.cloudflare.workerInvocations = invocations;
  if (invocations == null) {
    console.log("cloudflare  worker invocations not measured: the account counter did not answer");
  } else {
    console.log(`cloudflare  ${invocations} worker invocations since ${since} (metered; allowance ${BUDGET.cloudflareWorkerInvocationsPerDay}/day)`);
    if (invocations > BUDGET.cloudflareWorkerInvocationsPerDay) {
      result.findings.push(
        `cloudflare: ${invocations} worker invocations over the ${BUDGET.cloudflareWorkerInvocationsPerDay}/day free allowance`,
      );
    }
  }
}

/** Metered Worker invocations, the number the free allowance is actually spent on. */
async function workerInvocations(token, since) {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!account) return null;
  const until = new Date().toISOString().slice(0, 19) + "Z";
  const query = `query($account:String!,$since:Time!,$until:Time!){
    viewer{ accounts(filter:{accountTag:$account}){
      workersInvocationsAdaptive(limit:100, filter:{datetime_geq:$since, datetime_leq:$until}){ sum{requests} } } }
  }`;
  const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables: { account, since, until } }),
  });
  const body = await res.json();
  if (!res.ok || body.errors?.length) return null;
  const rows = body.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive ?? [];
  return rows.reduce((sum, r) => sum + (r.sum?.requests ?? 0), 0);
}

async function cloudinary() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud || !key || !secret) {
    return notMeasured("cloudinary", "CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY or CLOUDINARY_API_SECRET is not set");
  }
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/usage`, {
    headers: { authorization: "Basic " + Buffer.from(`${key}:${secret}`).toString("base64") },
  });
  if (!res.ok) return notMeasured("cloudinary", `usage endpoint ${res.status}`);
  const usage = await res.json();
  const storage = usage.storage?.usage ?? 0;
  const bandwidth = usage.bandwidth?.usage ?? 0;
  // The credits counter is the number that decides how long the account lasts, and this collector
  // was printing storage and bandwidth without it - so the one figure anyone asked for was the one
  // figure it did not have. `used` is cumulative for the billing cycle; two snapshots a day apart
  // give the burn rate, which is what a stale reading cannot.
  const creditsUsed = usage.credits?.usage ?? null;
  const creditsLimit = usage.credits?.limit ?? null;
  console.log(
    `cloudinary  storage ${(storage / 1073741824).toFixed(2)} GB, bandwidth ${(bandwidth / 1073741824).toFixed(2)} GB, `
    + `credits ${creditsUsed === null ? "not reported" : creditsUsed}${creditsLimit === null ? "" : ` of ${creditsLimit}`}`,
  );
  result.sources.cloudinary = {
    measured: true,
    storageBytes: storage,
    bandwidthBytes: bandwidth,
    requests: usage.requests ?? null,
    creditsUsed,
    creditsLimit,
    readAt: new Date().toISOString(),
  };
  if (bandwidth > BUDGET.cloudinaryBandwidthBytesPerDay) {
    result.findings.push(
      `cloudinary: ${(bandwidth / 1073741824).toFixed(2)} GB bandwidth over ${(BUDGET.cloudinaryBandwidthBytesPerDay / 1073741824).toFixed(0)} GB`,
    );
  }
  if (storage > BUDGET.cloudinaryStorageBytes) {
    result.findings.push(
      `cloudinary: ${(storage / 1073741824).toFixed(2)} GB storage over ${(BUDGET.cloudinaryStorageBytes / 1073741824).toFixed(0)} GB`,
    );
  }
}

supabase();
await cloudflare();
await cloudinary();

writeFileSync(snapshotPath, JSON.stringify(result, null, 2) + "\n");
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) {
  const lines = Object.entries(result.sources).map(([name, s]) =>
    s.measured ? `- ${name}: measured` : `- ${name}: not measured (${s.why})`,
  );
  try {
    execFileSync("bash", ["-c", 'cat >> "$GITHUB_STEP_SUMMARY"'], {
      input: `\n### resource usage\n${lines.join("\n")}\n${result.findings.map((f) => `- OVER: ${f}`).join("\n")}\n`,
      encoding: "utf8",
    });
  } catch {
    /* the exit code is the gate */
  }
}
if (result.findings.length) {
  console.error(`resource usage: ${result.findings.length} ceiling(s) crossed`);
  for (const f of result.findings) console.error("  " + f);
  process.exitCode = 1;
} else {
  console.log("resource usage: inside every ceiling that could be measured");
}
