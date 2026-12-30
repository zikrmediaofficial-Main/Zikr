import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
// Comments are stripped before anything is matched: a guard that reads source text raw can be
// satisfied by a comment describing the statement instead of the statement. The ratchet in
// source-text-guards-strip-comments.test.mjs is what found this one.
import { stripSqlComments } from "../lib/source-code.mjs";

// The trigger is the only guard that covers a writer outside this repository, so its shape is pinned
// here rather than trusted to review: what it fires on, what it refuses, and the exemptions it makes
// - in the migration, where the next person will look for them.
//
// The two failures it exists for are in the migration header: JuOV5ssu4KA (empty textAr, boilerplate
// narrated) and the seven quran rows that carried their card label in the body field.

const NAME = "20261230190000_source_locked_text_cannot_be_blanked";
/**
 * The migration's own prose, comments included.
 *
 * The statement assertions below read `sql`, which is stripped, because a `--` comment can stand in
 * for a statement. These two assertions are about the header itself - the register that tells the
 * next reader which exemptions exist and which of them cover nothing - so they read the prose, and
 * the name says which one this is.
 */
function migrationProse(path: string): string {
  return readFileSync(path, "utf8");
}
const prose = migrationProse(`supabase/migrations/${NAME}.sql`);
const sql = stripSqlComments(readFileSync(`supabase/migrations/${NAME}.sql`, "utf8"));
const rollbackPath = `supabase/rollbacks/${NAME}.rollback.sql`;

assert.ok(existsSync(rollbackPath), "the migration has a rollback file");
const rollback = stripSqlComments(readFileSync(rollbackPath, "utf8"));

// It fires on UPDATE. An insert is the writers' own business and every writer already guards its row;
// a trigger here would refuse the seeders that legitimately build a row in two steps.
assert.match(sql, /before update on public\.video_generation_requests/, "it is a before-update trigger");
assert.match(sql, /for each row/, "row-level, not statement-level");
assert.ok(!/before insert on public\.video_generation_requests/.test(sql), "it does not fire on insert");

// The scope is the four categories whose film is the source itself.
for (const category of ["adhkar", "hadith", "quran", "dua"]) {
  assert.ok(sql.includes(`'${category}'`), `it names ${category} as source-locked`);
}

// It refuses ONLY a non-empty body becoming empty. A row that is already empty must stay repairable:
// writing words into an empty field is the repair for both published failures.
assert.match(sql, /before_text = ''/, "an already-empty body returns early");
assert.match(sql, /after_text <> ''/, "a body that still has words returns early");
assert.match(sql, /raise exception/, "and the remaining case raises");

// THE EXEMPTIONS ARE IN THE FILE, with their reasons. A trigger with an invisible exemption is how
// the next person concludes the guard does not work.
assert.match(sql, /new\.content is null/, "a document removed entirely is not an emptied one");
assert.match(sql, /memoryPurged/, "the admin purge is exempt, by the marker it writes");
assert.match(sql, /placement', ''\) = 'manual'/, "the manual episode placement writer is exempt");
assert.match(sql, /prophet_story_episode/, "and the prophet-story content type with it");

// WHERE THE VALUE LIVES. provider is a column on the table (20261002100000_multi_provider_free_video_
// engine.sql), written row-level by the placement writer, and the prophet-story seeders also put it in
// content.ai. An exemption read from the wrong location never fires and looks like coverage.
assert.match(sql, /new\.provider/, "the provider exemption reads the COLUMN");
assert.match(
  sql,
  /content -> 'ai' ->> 'provider'/,
  "and the content.ai key the prophet-story seeders write",
);
assert.match(sql, /new\.content ->> 'type', ''\) = 'prophet_story_episode'/, "type is a content key, read as one");
assert.ok(
  !/new\.content ->> 'provider', ''\) = 'claymation-manual'\s*\n\s*or coalesce\(new\.content -> 'type'/.test(sql),
  "the provider exemption is not content-only",
);

// And the migration says out loud that exemptions 2 and 3 are unreachable under the category gate
// today, so the next reader does not mistake them for coverage of a door they do not cover.
assert.match(prose, /not reachable today/, "the migration states which exemptions the gate already excludes");

// Each exemption says why, in the header, where someone deciding whether to keep it will read it.
for (const reason of [
  "video-purge/route.ts",
  "manual-episode-placement.ts",
  "20261218130000_video_request_requires_source.sql",
]) {
  assert.ok(prose.includes(reason), `the exemption list names ${reason}`);
}

// The rollback undoes exactly the two objects, trigger first so no window exists with a dangling one.
assert.match(rollback, /drop trigger if exists video_generation_request_source_text_guard/, "the rollback drops the trigger");
assert.match(rollback, /drop function if exists public\.video_request_source_text_cannot_be_blanked/, "and the function");
assert.ok(
  rollback.indexOf("drop trigger") < rollback.indexOf("drop function"),
  "the trigger goes before the function it calls",
);

// And the header says what the guard is for, because a trigger whose reason is not written down is
// removed by the first person it inconveniences.
assert.ok(prose.includes("JuOV5ssu4KA"), "the header names the published failure");
assert.ok(prose.includes("2854ce9b"), "and the request that produced it");

console.log("source-locked text guard: fires on update only, refuses emptying only, exemptions named");
