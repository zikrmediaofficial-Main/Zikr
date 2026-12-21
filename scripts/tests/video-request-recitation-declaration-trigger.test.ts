import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The trigger that refuses a request row which cites a verse and says nothing about its recitation.
// Pinned here because the trigger cannot be exercised without applying it: a migration that has not
// run is a promise, and this writes the promise down precisely enough to be checked.
const path = "supabase/migrations/20261221180000_video_request_requires_recitation_declaration.sql";
const sql = readFileSync(path, "utf8");

assert.match(sql, /create or replace function public\.video_generation_request_requires_recitation_declaration\(\)/, "the guard is a named function");
assert.match(sql, /before insert on public\.video_generation_requests/, "it runs before the row is written");
assert.match(sql, /for each row/, "row-level: a statement-level trigger cannot name the row it refused");
assert.ok(!/for each statement/.test(sql), "not statement-level");
assert.match(sql, /execute function public\.video_generation_request_requires_recitation_declaration\(\)/, "the trigger executes the guard");

// Scope: rows that cite a verse, and nothing else. The wider first draft would have refused every
// insert from every writer that does not yet set a declaration.
assert.match(sql, /cited ~ '\^quran:\[0-9\]\{1,3\}:\[0-9\]\{1,3\}\$'/, "a quran:SSS:AAA source is in scope");
assert.match(sql, /new\.content ->> 'surahId'/, "so is surahId");
assert.match(sql, /new\.content ->> 'ayahNumber'/, "with ayahNumber");
assert.match(sql, /if not cites_verse then\s*\n\s*return new;/, "everything outside the scope passes untouched");

// The declaration is a field with an exact value, never prose.
assert.match(sql, /new\.content ->> 'recitationSourceId'/, "recitationSourceId counts");
assert.match(sql, /lower\(coalesce\(new\.content ->> 'hasRecitation', ''\)\) in \('true', 'false'\)/, "hasRecitation counts only as true or false");
assert.match(sql, /jsonb_typeof\(new\.content -> 'recitationChapters'\) = 'array'/, "recitationChapters counts only as an array");
assert.ok(!/ilike '%recitation%'/.test(sql), "the check does not search text for the word recitation");

// The refusal names the request and says what to add, in the panel's words.
assert.match(sql, /errcode = '23514'/, "a check-violation code, not a generic error");
assert.match(sql, /format\(\s*\n?\s*'لم يُقبل طلب «%s»/, "the message names the request by title");
assert.match(sql, /recitationSourceId/, "the message names the field to add");
assert.match(sql, /hasRecitation=false/, "and the alternative for a film with no recitation");

// What it does not cover is written next to what it does.
assert.match(sql, /WHAT THIS DOES NOT COVER/, "the migration states its limits");
assert.match(sql, /A row that carries no verse citation/, "including the rows outside its scope");
assert.match(sql, /Updates\./, "and updates, which it deliberately does not fire on");
assert.match(sql, /A row that cites no verse but still plays a recitation/, "including the shape the narration gate covers, not this one");
assert.match(sql, /INTERFACE, for the narration and verse-gate work/, "and the interface those lanes should read rather than reinvent");
assert.match(sql, /citesScripture\(\)/, "pointing at the predicate that already exists on the TypeScript side");

// Runtime proof is owed and is not claimed here.
assert.match(sql, /READ THIS BEFORE ASSUMING|read this before assuming|WHAT THIS DOES NOT COVER/i, "the limits are stated for the person applying it");

console.log(
  "Video request recitation-declaration trigger contracts passed. SHAPE ONLY: this asserts what the " +
    "migration says, not that a database refuses an insert. Runtime proof is owed and is produced by " +
    "applying the migration and inserting a verse-citing row with no declaration.",
);
