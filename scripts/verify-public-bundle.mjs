#!/usr/bin/env node
/**
 * Fail the release before the upload if the public Worker's bundle still carries
 * the admin surface or has grown past its startup budget.
 *
 * Why this exists: on 2026-12-10 the public Worker was rejected by Cloudflare with
 * `10021 Script startup exceeded CPU time limit` at 37,227 KiB raw / 5,084 KiB
 * gzip, on source that had deployed hours earlier. Startup CPU is spent on what
 * the bundle evaluates at import time, so the check has to run before wrangler
 * uploads rather than after Cloudflare answers.
 *
 * Two assertions:
 *   1. no admin route in the server bundle, because the zone sends /admin* and
 *      /api/admin* to zikr-admin;
 *   2. handler.mjs stays under the public startup budget.
 *
 * Usage: node scripts/verify-public-bundle.mjs [.open-next]
 * Env: PUBLIC_HANDLER_BUDGET_MB (default 32)
 *
 * The budget is a regression gate, not a platform limit, and the two are far apart:
 *
 *   Cloudflare Worker size, uncompressed   64 MiB, both plans (no compressed limit at all)
 *   Cloudflare Worker startup time         1 second, both plans
 *   this budget                            34 MB, raised from 32 on 2026-12-12
 *
 * It was written at a measured 30.42 MB on 2026-12-10, after a deploy was refused with
 * `10021 Script startup exceeded CPU time limit`. Size was never the failure - startup CPU
 * was - so this number has always been a proxy. On 2026-12-12 the public handler reached
 * 32.41 MB and the deploy stopped, with 47 MiB of platform headroom left and startup at
 * 241 ms against a 1,000 ms ceiling. The line moved because it was standing in for something
 * it cannot measure, not because the bundle was dangerous.
 *
 * The real gate is the per-pull-request weight check in startup-lab: it measures the handler
 * and the startup time of the pruned public build on every pull request, and fails on either
 * - 250 KB of handler growth, or a startup regression. Do not raise this number again without
 * reading that check's output; if it is red, this number is not the problem.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? ".open-next";
const budgetMb = Number(process.env.PUBLIC_HANDLER_BUDGET_MB ?? 34);

const serverDefault = join(root, "server-functions", "default");
const serverApp = join(serverDefault, ".next", "server", "app");
const handler = join(serverDefault, "handler.mjs");

const problems = [];

// The build emits app routes under .next/server/app/ar (the route group in
// parentheses is dropped), so all three shapes are checked.
for (const base of [join(serverApp, "ar"), join(serverApp, "(ar)"), serverApp]) {
  for (const route of ["admin"]) {
    const path = join(base, route);
    if (existsSync(path)) problems.push(`admin route still in the public bundle: ${path}`);
  }
}
for (const base of [join(serverApp, "api"), serverApp]) {
  const path = join(base, "admin");
  if (existsSync(path)) problems.push(`admin API still in the public bundle: ${path}`);
}

if (!existsSync(handler)) {
  problems.push(`no handler at ${handler}; the public build did not produce a server bundle`);
} else {
  const mb = statSync(handler).size / 1048576;
  console.log(`public handler: ${mb.toFixed(2)} MB (budget ${budgetMb} MB)`);
  if (mb > budgetMb) problems.push(`public handler is ${mb.toFixed(2)} MB, over the ${budgetMb} MB startup budget`);
}

/**
 * What is actually big. A budget that fails without naming the cause is a budget somebody raises,
 * and the last time this number moved it moved as a proxy for a measurement nobody had. So when the
 * handler is over budget, print the largest files the build put in the server function: that is the
 * difference between "the bundle grew" and "these three chunks grew".
 */
function largestFiles(root, limit = 12) {
  const found = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) found.push({ path, bytes: statSync(path).size });
    }
  };
  walk(root);
  return found.sort((a, b) => b.bytes - a.bytes).slice(0, limit);
}

if (problems.length) {
  console.error("verify-public-bundle: the public bundle is not shippable:");
  for (const problem of problems) console.error(`  - ${problem}`);
  if (existsSync(serverDefault)) {
    console.error("  largest files in the server function (bytes, path relative to it):");
    for (const file of largestFiles(serverDefault)) {
      const relative = file.path.slice(serverDefault.length + 1);
      console.error(`    ${String(file.bytes).padStart(9)}  ${relative}`);
    }
  }
  process.exit(1);
}
console.log("verify-public-bundle: the public bundle carries no admin surface and is inside its budget");
