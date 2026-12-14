#!/usr/bin/env node
/**
 * Collects the free-tier usage that a pipeline can measure for itself, in the
 * shape scripts/free-tier-budget.mjs already understands.
 *
 * Nothing here is estimated. A metric that cannot be read is left out of the
 * file, and free-tier-budget.mjs reports it as unknown rather than as zero.
 *
 * Usage:
 *   node scripts/collect-free-tier-usage.mjs --out /tmp/free-tier-usage.json
 *
 * Credentials it reads, all optional and independent:
 *   CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID  -> Worker requests, exceededResources and CPU p99 (UTC day)
 *   SUPABASE_DB_URL                               -> database size and stored bytes
 */

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const outPath = outIndex >= 0 ? args[outIndex + 1] : null;

export function previousUtcDay(now = new Date()) {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
  return { start: start.toISOString(), end: end.toISOString(), label: start.toISOString().slice(0, 10) };
}

async function cloudflareWorkerUsage({ token, accountId, day }) {
  const query = `query { viewer { accounts(filter:{accountTag:"${accountId}"}) {
    invocations: workersInvocationsAdaptive(limit:100, filter:{datetime_geq:"${day.start}", datetime_leq:"${day.end}"}) {
      dimensions { scriptName } sum { requests } quantiles { cpuTimeP50 cpuTimeP99 }
    }
    byStatus: workersInvocationsAdaptive(limit:100, filter:{datetime_geq:"${day.start}", datetime_leq:"${day.end}"}) {
      dimensions { scriptName status } sum { requests }
    }
  } } }`;
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.errors) {
    throw new Error(`Cloudflare GraphQL ${response.status}: ${JSON.stringify(body.errors ?? body).slice(0, 200)}`);
  }
  const account = body.data?.viewer?.accounts?.[0] ?? {};
  const groups = account.invocations ?? [];
  const requests = groups.reduce((sum, group) => sum + (group.sum?.requests ?? 0), 0);
  // CPU is the p50 of the busiest script, not the highest p50 in the account: a
  // low-traffic Worker with a heavy cold start would otherwise set the number.
  const busiest = groups.reduce((top, group) => ((group.sum?.requests ?? 0) > (top?.sum?.requests ?? -1) ? group : top), null);
  const cpuP50Ms = (busiest?.quantiles?.cpuTimeP50 ?? 0) / 1000;
  const cpuP99Ms = (busiest?.quantiles?.cpuTimeP99 ?? 0) / 1000;
  // The count that matters: invocations Cloudflare terminated for exceeding
  // their resource limits. A median CPU time cannot tell a healthy stack from a
  // failing one, because the floor for a rendered page already sits near the
  // free-plan limit.
  const exceededResources = (account.byStatus ?? [])
    .filter((group) => group.dimensions?.status === "exceededResources")
    .reduce((sum, group) => sum + (group.sum?.requests ?? 0), 0);
  return {
    requests,
    exceededResources,
    cpuP50Ms,
    cpuP99Ms,
    cpuScript: busiest?.dimensions?.scriptName ?? null,
    scripts: groups.map((g) => g.dimensions?.scriptName).filter(Boolean),
  };
}

function supabaseUsage(databaseUrl) {
  const run = (sql) =>
    Number(execFileSync("psql", [databaseUrl, "-At", "-c", sql], { encoding: "utf8", timeout: 20000 }).trim());
  const databaseMb = Math.round((run("select pg_database_size(current_database())") / (1024 * 1024)) * 10) / 10;
  const storageMb =
    Math.round(
      (run("select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects") / (1024 * 1024)) * 10,
    ) / 10;
  return { databaseMb, storageMb };
}

async function main() {
  const services = {};
  const skipped = [];
  const day = previousUtcDay();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (token && accountId) {
    try {
      const usage = await cloudflareWorkerUsage({ token, accountId, day });
      services["cloudflare-workers-requests"] = { used: usage.requests, note: `UTC day ${day.label}` };
      services["cloudflare-workers-exceeded-resources"] = {
        used: usage.exceededResources,
        note: `invocations terminated for exceeding their limits, UTC day ${day.label}`,
      };
      if (usage.cpuP99Ms > 0) {
        services["cloudflare-workers-cpu-p99"] = {
          used: usage.cpuP99Ms,
          note: `p99 ms on ${usage.cpuScript ?? "the busiest Worker"}, UTC day ${day.label} (trend only)`,
        };
      }
    } catch (error) {
      skipped.push(`cloudflare: ${error.message}`);
    }
  } else {
    skipped.push("cloudflare: CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID is not set");
  }

  const databaseUrl = process.env.SUPABASE_DB_URL?.trim();
  if (databaseUrl) {
    try {
      const usage = supabaseUsage(databaseUrl);
      services["supabase-database"] = { used: usage.databaseMb, note: "measured live" };
      services["supabase-storage"] = { used: usage.storageMb, note: "summed across buckets" };
    } catch (error) {
      skipped.push(`supabase: ${String(error.message).split("\n")[0]}`);
    }
  } else {
    skipped.push("supabase: SUPABASE_DB_URL is not set");
  }

  const payload = { recordedAt: new Date().toISOString(), services, skipped };
  const text = JSON.stringify(payload, null, 2);
  if (outPath) writeFileSync(outPath, text + "\n");
  console.log(text);
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith("collect-free-tier-usage.mjs")) {
  process.exit(await main());
}
