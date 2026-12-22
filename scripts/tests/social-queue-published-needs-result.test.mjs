import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

/**
 * 'published' must mean a provider said so, and the table must refuse it otherwise.
 *
 * On 2026-12-22 three rows were found published with metadata.platformResults = {} and one shared
 * published_at, with no attempt record and no remote id. Their films were on the channel once, from
 * the parent rows that uploaded them - so the queue had recorded an outcome that never happened. No
 * code path in the repository writes that state, which is why the guard belongs on the table: a check
 * inside a branch cannot constrain a writer that never enters the branch.
 *
 * The migration is SQL and cannot be executed here, so this pins what the SQL must contain and in
 * what order. The refusal itself was proved against the live table in a transaction that rolled back,
 * and that proof is in the pull request, not in this file.
 */

const path = "supabase/migrations/20261222120000_social_publish_queue_published_needs_result.sql";
assert.ok(existsSync(path), `the migration that constrains 'published' must exist at ${path}`);
const sql = stripComments(readFileSync(path, "utf8"));

const constraintAt = sql.indexOf("ADD CONSTRAINT social_publish_queue_published_needs_result");
assert.notEqual(constraintAt, -1, "the migration must add the constraint that refuses 'published' with no result");

// Order: the three rows violate the constraint, so they are corrected first. A migration that adds the
// constraint first fails on its own data, and a failed migration that someone then "fixes" by dropping
// the constraint is how a guard disappears.
const correctionAt = sql.indexOf("UPDATE public.social_publish_queue");
assert.notEqual(correctionAt, -1, "the migration must correct the rows that violate the constraint");
assert.ok(
  correctionAt < constraintAt,
  "the row correction must come BEFORE the constraint is added: the three rows violate it, so adding it first fails on its own data",
);
for (const id of [
  "5fa38565-74ae-4adb-806f-beff1f4ce939",
  "a82e7f84-9653-4fce-bfc4-18863291589f",
  "6c7d2fa6-0cc4-494b-9065-ea12f5324fd9",
]) {
  assert.ok(sql.includes(id), `the correction must name row ${id}: a correction that finds its rows by pattern is a correction nobody can audit`);
}

// The NULL-safe form. jsonb_typeof returns NULL when the key is absent and a CHECK treats NULL as
// satisfied, so `metadata -> 'platformResults' <> '{}'` alone would let a row with no result key at
// all through - the same defect wearing a different shape.
assert.ok(
  sql.includes("jsonb_typeof(metadata -> 'platformResults') = 'object'"),
  "the constraint must require an object, not merely a non-empty value",
);
assert.ok(
  /\) IS TRUE/.test(sql),
  "the constraint must end in IS TRUE: a CHECK treats a NULL result as satisfied, so the obvious form lets a row with no platformResults key through",
);

// published_at is cleared on the corrected rows: they did not publish, and leaving the timestamp would
// keep the false claim in the column the guard reads.
assert.ok(
  /published_at = NULL/.test(sql),
  "the correction must clear published_at: the row did not publish, and the column is what a reader trusts",
);
assert.ok(
  sql.includes("supersededPublishedAtRecord"),
  "the correction must keep the wrong timestamp in metadata rather than discarding it, so the record stays auditable",
);

console.log("Social queue published-needs-result contract passed: the migration corrects first, constrains second, and the constraint is NULL-safe.");
