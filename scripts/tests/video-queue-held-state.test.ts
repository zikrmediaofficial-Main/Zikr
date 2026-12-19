/**
 * The `held` state is only a hold if nothing claims it.
 *
 * A hold that lives in a message is not a hold: on 19 December row 772dee31 was parked by an
 * instruction, and a stray write of `pending` put it back in front of the worker. The fix is a
 * status value that no query selects - `held` - and this file is what keeps that true.
 *
 * It does not assert that the code says "held" anywhere. It asserts the property that makes the
 * value safe: EVERY status filter on video_generation_requests is an allow-list, and none of them
 * names `held`. A denylist (`status=not.eq.held`) or an allow-list that grows to include it would
 * both fail here, which is the two ways this could stop working.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const MIGRATION = "supabase/migrations/20261219193000_video_requests_held_state.sql";

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(entry)) out.push(full);
  }
  return out;
}

const FILES = [...walk("src"), ...walk("scripts")];
const filters: Array<{ file: string; url: string; status: string }> = [];
for (const file of FILES) {
  if (file.endsWith("video-queue-held-state.test.ts")) continue;
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  for (const match of source.matchAll(/video_generation_requests\?[^"'`\n]*/g)) {
    const url = match[0];
    const status = /[&?]status=([^&"'`\s]*)/.exec(url)?.[1];
    if (status) filters.push({ file, url, status });
  }
}

assert.ok(filters.length >= 4, `the scan found ${filters.length} status filters on video_generation_requests; expected at least 4, so an empty scan is not a pass`);

for (const { file, status } of filters) {
  assert.ok(
    !/^(not\.|neq\.)/.test(status),
    `${file} selects video_generation_requests with a denylist (status=${status}). A denylist grows to include every new status by accident, which is how a held row would get claimed. Use an allow-list.`,
  );
  assert.ok(
    !/\bheld\b/.test(status),
    `${file} selects video_generation_requests with status=${status}, which names the held state. A held row must not be claimable by anything - if this filter is meant to read held rows, it must not be one that claims or renders them.`,
  );
}

const migration = readFileSync(MIGRATION, "utf8");
assert.match(migration, /'held'/, "the migration adds the held status");
assert.match(migration, /hold_reason/, "and the column that says why");
assert.match(migration, /held_at/, "and when it was placed");

// The reason a hold is not just a cancelled row: the two mean different things to whoever finds it.
assert.match(migration, /not a synonym for `failed`|not `cancelled`/, "the migration records what a hold is not");

console.log(`video queue held state: ${filters.length} status filters on video_generation_requests are allow-lists and none names held.`);
