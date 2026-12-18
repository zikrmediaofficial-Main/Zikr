import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  cairoDayKey,
  conflictingQuranRow,
  nextCairoDayStart,
  type QuranQueueRow,
} from "../../src/features/social/services/quran-day-uniqueness";

// One Cairo day publishes one film of a surah.
//
// Two paths film the same surah: the worker's bundled recitation catalogue, and a manual per-ayah film. Both
// films may exist - two recitations of one surah is legitimate for a channel - but the day's other slot is
// for a different surah, not a second cut of this one. The second film moves to the next day rather than
// being dropped, because a film with no queue row is the stock that could never be published at all.

const row = (id: string, scheduledAt: string | null, surahId: number | null): QuranQueueRow => ({
  id,
  scheduled_at: scheduledAt,
  surahId,
});

// The day is read in Cairo, not UTC. 22:30Z on 17 December is 00:30 on 18 December in Cairo, so a row
// scheduled then belongs to the 18th and competes with the 18th's films.
assert.equal(cairoDayKey("2026-12-17T21:30:00.000Z"), "2026-12-17", "21:30Z is still the 17th in Cairo");
assert.equal(cairoDayKey("2026-12-17T22:30:00.000Z"), "2026-12-18", "22:30Z is already the 18th in Cairo");
assert.equal(cairoDayKey("2026-07-15T21:30:00.000Z"), "2026-07-16", "and in summer, 21:30Z is the 16th, because Cairo is UTC+3");
assert.equal(cairoDayKey(null), null);
assert.equal(cairoDayKey("not a date"), null);

// The conflict is the same surah on the same day, and nothing else.
const rows: QuranQueueRow[] = [
  row("a", "2026-12-18T04:30:00.000Z", 36), // 06:30 Cairo, 18 December, surah 36
  row("b", "2026-12-18T18:00:00.000Z", 55), // 20:00 Cairo, 18 December, surah 55
  row("c", "2026-12-19T04:30:00.000Z", 36), // 06:30 Cairo, 19 December, surah 36 again
];
assert.equal(conflictingQuranRow(rows, 36, "2026-12-18"), "a", "the same surah on the same day is a conflict");
assert.equal(conflictingQuranRow(rows, 36, "2026-12-19"), "c", "and the next day is its own day");
assert.equal(conflictingQuranRow(rows, 55, "2026-12-19"), null, "a different surah is not a conflict");
assert.equal(conflictingQuranRow(rows, 1, "2026-12-18"), null, "a surah with no row that day is free");
assert.equal(conflictingQuranRow([], 36, "2026-12-18"), null, "an empty day is free");
assert.equal(conflictingQuranRow([row("d", null, 36)], 36, "2026-12-18"), null, "a row with no scheduled time cannot conflict");
assert.equal(conflictingQuranRow([row("e", "2026-12-18T04:30:00.000Z", null)], 36, "2026-12-18"), null, "a row whose surah could not be read is ignored, not guessed");
assert.equal(conflictingQuranRow(rows, 0, "2026-12-18"), null, "a request with no surah is not subject to this rule");

// The move target is the first instant of the next Cairo day, in every season.
assert.equal(nextCairoDayStart("2026-12-18"), "2026-12-18T22:00:00.000Z", "the start of 19 December in Cairo is 22:00Z on the 18th, in winter");
assert.equal(nextCairoDayStart("2026-07-15"), "2026-07-15T21:00:00.000Z", "Cairo midnight in summer is 21:00Z, because Egypt is UTC+3");
assert.equal(nextCairoDayStart("2026-12-31"), "2026-12-31T22:00:00.000Z", "a year boundary is still a day boundary");
assert.equal(nextCairoDayStart("nonsense"), null);

// The enqueue path must consult the rule before it writes, and move rather than drop.
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(
  worker,
  /const dayRows = dayKey \? await quranQueueRowsForDay\(dayKey, signal\) : \[\];/,
  "the enqueue path reads the day's rows once",
);
assert.match(
  worker,
  /const clash = dayKey \? conflictingQuranWindowRow\(dayRows, \{ surahId, window \}, dayKey\) : null;/,
  "and asks the rule which passage already publishes that day",
);
assert.match(
  worker,
  /const neighbour = sameSurahDifferentWindowRow\(dayRows, \{ surahId, window \}, dayKey\);/,
  "a second window of the same surah is allowed, and said so in the log",
);
assert.match(
  worker,
  /const window = quranWindowFromContent\(request\.content, bundledQuranAyahCount\);/,
  "and it asks with the window the film covers, not only with its surah",
);
assert.match(
  worker,
  /const moved = await reserveScheduledAt\(targets, undefined, nextDay\);/,
  "a conflicting film is re-reserved for the next Cairo day rather than refused or dropped",
);
assert.match(
  worker,
  /scheduledAt = moved;/,
  "and the moved time is the one written on the row",
);
assert.doesNotMatch(
  worker,
  /return "not_required";\s*\n\s*\}\s*\n\s*await adminRequest\("\/rest\/v1\/social_publish_queue", \{\s*\n\s*method: "POST"/,
  "a surah conflict must not become a film that is never queued",
);

console.log("quran day uniqueness: one Cairo day publishes one passage once, and a second window of the same surah is a different passage");
