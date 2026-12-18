import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The trigger that refuses a prophet story request with no source at INSERT time.
// This test pins its shape, because the trigger itself cannot be exercised without
// applying it to a database: a migration that has never run is a promise, and the
// promise is at least written down precisely here.
const path = "supabase/migrations/20261218130000_video_request_requires_source.sql";
const sql = readFileSync(path, "utf8");

assert.match(sql, /create or replace function public\.video_generation_request_requires_source\(\)/, "the guard is a named function");
assert.match(sql, /before insert on public\.video_generation_requests/, "it runs before the row is written");
assert.match(sql, /execute function public\.video_generation_request_requires_source\(\)/, "the trigger executes the guard");

// Scope: the shape the committed writer produces, and nothing else. The claymation
// renderer completes rows without a source by design - five of the six rows in the wider
// shape have a rendered master and no sourceId - so a wider condition would refuse a path
// that works. This test pins the narrow one so nobody widens it back without counting first.
assert.match(sql, /coalesce\(new\.content ->> 'workflow', ''\) = 'prophet-story'/, "scoped to prophet-story requests");
assert.ok(!/new\.category, ''\) = 'story'/.test(sql), "the category clause is gone: it caught five completed claymation rows");
assert.ok(!/coalesce\(new\.provider, ''\) = 'claymation-manual'/.test(sql), "the provider clause is gone for the same reason");
assert.match(sql, /if not is_prophet_story then\s*\n\s*return new;/, "everything outside the scope passes untouched");

// It must read both field names the writers use, and accept either.
assert.match(sql, /new\.content ->> 'sourceId'/, "reads sourceId");
assert.match(sql, /new\.content ->> 'curatedSourceId'/, "reads curatedSourceId too");

// The refusal has to name the request, in the admin's words, with a usable code.
assert.match(sql, /errcode = '23514'/, "a check-violation code, not a generic error");
assert.match(sql, /format\(\s*\n?\s*'لم يُقبل طلب «%s»/, "the message names the request by title");
assert.match(sql, /new\.title/, "the title comes from the row");
assert.match(sql, /مصدرًا منشورًا محددًا/, "the message says what is missing");
assert.match(sql, /مكتبة المصادر/, "the message says where to fix it");

// A trigger that fires on every row of every table write would be an outage; this one
// only ever inspects the rows in scope.
assert.ok(!/before insert on public\.video_generation_requests\s+for each statement/.test(sql), "row-level, not statement-level");

console.log("Video request source trigger contracts passed (shape only - runtime proof comes when it is applied).");

// The scope has a hole, and the hole has to be written down next to the scope. The row that
// started this was written by the manual episode placement path, which sets no workflow - so
// this trigger would not have refused it. A reader who finds a guard on the table will assume
// the table is guarded; the comment says otherwise.
assert.match(sql, /WHAT THIS DOES NOT COVER/, "the migration states what it does not cover");
assert.match(sql, /manual-episode-placement\.ts/, "it names the writer whose rows it cannot refuse");
assert.match(sql, /claymation-manual/, "and the claymation shape it deliberately leaves alone");
assert.match(sql, /do not intersect/, "and says plainly that the scope and that door do not meet");
console.log("Trigger scope-limits contract passed.");
