/**
 * Every table the content console lists must let an admin read a draft.
 *
 * The console reads through the user session, so RLS is the whole of its visibility: a table whose
 * only SELECT policy is `published = true` cannot show a draft to the person whose job is to review
 * it. On 2026-12-19 that was true of exactly one table, articles, and it cost more than a missing
 * row: the delete path refuses a published row and says «أخفه أولًا», so hiding a row removed it
 * from the panel and made the delete unreachable — the documented path could not be completed.
 *
 * stories, competitions, memorization_plans and pinned_messages already grant
 * `published = true OR private.is_admin_user()` to authenticated callers. This holds the fifth in
 * line with them, and holds all five together so the next table added to the console cannot quietly
 * arrive without the same clause.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const MANAGED_TABLES = ["articles", "stories", "competitions", "memorization_plans", "pinned_messages"];

const migrations = readdirSync("supabase/migrations")
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(`supabase/migrations/${name}`, "utf8"));

/** The most recent policy statement for a table, by file order, is the one that stands. */
function latestPolicyFor(table: string) {
  let latest: string | null = null;
  for (const sql of migrations) {
    for (const match of sql.matchAll(/create policy\s+"?([a-z0-9_ ]+)"?\s+on\s+public\.([a-z_]+)\s+for\s+select[^;]*;/gi)) {
      if (match[2].toLowerCase() === table) latest = match[0];
    }
  }
  return latest;
}

function allSelectPoliciesFor(table: string) {
  const found: string[] = [];
  for (const sql of migrations) {
    for (const match of sql.matchAll(/create policy\s+"?([a-z0-9_ ]+)"?\s+on\s+public\.([a-z_]+)\s+for\s+select[^;]*;/gi)) {
      if (match[2].toLowerCase() === table) found.push(match[0]);
    }
  }
  return found;
}

for (const table of MANAGED_TABLES) {
  const policies = allSelectPoliciesFor(table);
  assert.ok(policies.length > 0, `${table} has no SELECT policy at all`);
  const adminReadable = policies.filter((policy) => /private\.is_admin_user\(\)/i.test(policy));
  assert.ok(
    adminReadable.length > 0,
    `${table}: no SELECT policy lets an admin read an unpublished row, so the console cannot list its drafts`,
  );
  const scopedToAuthenticated = adminReadable.some((policy) => /to\s+authenticated/i.test(policy));
  assert.ok(scopedToAuthenticated, `${table}: the admin read policy must be scoped to authenticated, not to public`);
  const publicPolicy = policies.find((policy) => /to\s+anon/i.test(policy));
  assert.ok(publicPolicy, `${table}: anon needs its own published-only policy`);
  assert.match(publicPolicy, /published\s*=\s*true/i, `${table}: the anon policy must be published-only`);
  assert.doesNotMatch(publicPolicy, /is_admin_user/i, `${table}: the anon policy must not carry the admin predicate`);
}

// The migration that fixed articles must be the last word on it, so a later broad policy cannot
// have re-opened it without this test noticing.
const articlesLatest = latestPolicyFor("articles");
assert.ok(articlesLatest, "articles has no SELECT policy");
assert.match(
  articlesLatest,
  /published\s*=\s*true\s+or\s+private\.is_admin_user\(\)/i,
  "the newest articles SELECT policy must carry the admin clause",
);

console.log("managed content: every console table lets an admin read a draft");
