/**
 * A quran skip says which shortage it is, because two different ones wore one message.
 *
 * On 18 December the Friday slot asked for chapter 62 by name, had no bundled recording of it, and
 * recorded "no bundled surah is unfilmed" against the slot. That is the general shortage's message, it
 * was false, and it sent the next lane to audit the filmable list when the answer was one missing file.
 * The two reasons are separate, and the count in the general one is read from the list rather than
 * typed, because the typed one said twelve while twenty-one chapters were bundled.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

const start = worker.indexOf("if (!surahContent || requestedSurahId === null) {");
const end = worker.indexOf("continue;", start);
assert.ok(start > -1 && end > start, "the quran skip block is where a slot with nothing to film is recorded");
const block = worker.slice(start, end);

// A chapter that resolves but has no bundled recording is a missing file, not a shortage.
assert.match(
  block,
  /const missingRecording = requestedSurahId !== null && !surahContent;/,
  "the skip separates a missing recording from a shortage of unfilmed chapters",
);
assert.match(block, /reasonAr: missingRecording\s*\n\s*\?/, "and the reason branches on that distinction");
assert.match(block, /لا توجد تلاوة محفوظة لسورة رقم/, "the missing-file reason names the chapter it is short of");

// The general shortage counts the list instead of asserting a number that goes stale.
assert.match(
  block,
  /السور المحفوظة في المستودع \(\$\{BUNDLED_QURAN_SURAH_IDS\.length\}\)/u,
  "the general reason reads the bundled count from BUNDLED_QURAN_SURAH_IDS",
);
assert.doesNotMatch(block, /12 سورة/u, "the stale twelve-chapter sentence is gone");

// The log line says the same thing as the recorded reason, so a reader of the run log is not told a
// different story from the control centre card.
assert.match(block, /surah \$\{requestedSurahId\} has no bundled recording/u, "the log names the chapter");
assert.match(block, /all \$\{BUNDLED_QURAN_SURAH_IDS\.length\} bundled surahs are filmed/u, "and carries the real count");
assert.doesNotMatch(block, /no bundled surah is unfilmed/u, "the false claim is not left in the log");

console.log("quran skip reason: a missing recording and a shortage say different things, and the count is read from the list");
