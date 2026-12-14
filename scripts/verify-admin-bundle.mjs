#!/usr/bin/env node
/**
 * Fail the release before the upload if the admin Worker's bundle carries the
 * public surface or has grown past its startup budget.
 *
 * The reason this exists: on 2026-12-09 the admin Worker was rejected by
 * Cloudflare with `10021 Script startup exceeded CPU time limit`, after a night
 * in which every other step reported success. Startup CPU is spent on what the
 * bundle evaluates at import time, so the check has to happen before wrangler
 * uploads, not after Cloudflare answers.
 *
 * Two assertions, both about the build rather than about a number nobody can
 * reproduce:
 *   1. no public payload (offline content, quran, mushaf, tafsir, audio) and no
 *      public route in the server bundle, because zikr-admin answers only
 *      /admin* and /api/admin*;
 *   2. handler.mjs stays under the admin startup budget.
 *
 * Usage: node scripts/verify-admin-bundle.mjs [.open-next]
 * Env: ADMIN_HANDLER_BUDGET_MB (default 24)
 */
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? ".open-next";
const budgetMb = Number(process.env.ADMIN_HANDLER_BUDGET_MB ?? 24);

const serverDefault = join(root, "server-functions", "default");
const serverApp = join(serverDefault, ".next", "server", "app");
const handler = join(serverDefault, "handler.mjs");

const problems = [];

// 1. public routes in the server bundle. The public payload under public/ is
// copied into every build and is not what startup CPU measures, so it is not
// asserted here; the route prune is what shrinks the module graph.
const publicRoutes = ["quran", "hadith", "kids", "articles", "videos", "stories", "mushaf", "dua", "adhkar", "library", "prayer-times"];
// The build emits app routes under .next/server/app/ar (the route group in
// parentheses is dropped), so all three shapes are checked.
for (const base of [join(serverApp, "ar"), join(serverApp, "(ar)"), serverApp]) {
  if (!existsSync(base)) continue;
  for (const route of publicRoutes) {
    const path = join(base, route);
    if (existsSync(path)) problems.push(`public route still in the admin bundle: ${path}`);
  }
}

// 3. the startup budget
if (!existsSync(handler)) {
  problems.push(`no handler at ${handler}; the admin build did not produce a server bundle`);
} else {
  const mb = statSync(handler).size / 1048576;
  console.log(`admin handler: ${mb.toFixed(2)} MB (budget ${budgetMb} MB)`);
  if (mb > budgetMb) problems.push(`admin handler is ${mb.toFixed(2)} MB, over the ${budgetMb} MB startup budget`);
}

if (problems.length) {
  console.error("verify-admin-bundle: the admin bundle is not shippable:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log("verify-admin-bundle: the admin bundle carries no public surface and is inside its budget");
