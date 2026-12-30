import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "../lib/source-code.mjs";
import {
  CHARS_PER_WORD,
  HADY_NARRATION_RATE,
  MEASURED_NARRATION_RATE,
  NARRATION_RATES,
  hadyNarrationRate,
  secondsForCharacters,
  secondsForWords,
  wordsForSeconds,
} from "../../src/features/videos/services/narration-rate";
import { NARRATION_CHARS_PER_SECOND } from "../../src/features/videos/services/render-duration";
import { NARRATION_WORDS_PER_MINUTE, wordsToSeconds } from "../../src/features/videos/services/programme-beats";

// Three files used to disagree about how fast a person speaks: 11 characters a second in the render
// budget, 90 words a minute in the beat sheets, 150 in the Hady show. The same 280-word script was 187
// seconds by one and 112 by another, and the Layl word cap and the Layl ceiling were written against
// different ones. These assertions hold the one table together and fail if a fourth number appears.

// ---- one table, and the two rates it holds are honest about themselves --------------------------
assert.deepEqual(Object.keys(NARRATION_RATES).sort(), ["hady", "measured"], "the table holds exactly two rates");
assert.equal(MEASURED_NARRATION_RATE.basis, "characters-per-second");
assert.equal(MEASURED_NARRATION_RATE.value, 11, "the measured rate is the renderer's own 11 characters a second");
assert.ok(MEASURED_NARRATION_RATE.source.includes("measured"), "and the table says it was measured");
assert.ok(HADY_NARRATION_RATE.source.includes("never measured"), "the Hady rate says plainly that it was chosen, not measured");

// The two rates are comparable without arithmetic in the reader, and the difference is stated rather
// than hidden: 150 against 120 is 25% faster, which makes every Hady estimate optimistic.
assert.equal(MEASURED_NARRATION_RATE.wordsPerMinute, 120, "11 characters a second is 120 words a minute at 5.5 characters a word");
assert.equal(HADY_NARRATION_RATE.wordsPerMinute, 150, "2.5 words a second is 150 words a minute");
const gap = (HADY_NARRATION_RATE.wordsPerMinute - MEASURED_NARRATION_RATE.wordsPerMinute) / MEASURED_NARRATION_RATE.wordsPerMinute;
assert.ok(Math.abs(gap - 0.25) < 0.01, "the Hady rate is 25% faster than the measured one, and that is recorded");

// ---- the conversions ---------------------------------------------------------------------------
assert.equal(secondsForCharacters(660), 60, "660 characters at 11 a second is one minute");
assert.equal(secondsForCharacters(CHARS_PER_WORD * 120), 60, "120 words is one minute at the measured rate");
assert.equal(secondsForWords(120), 60, "words and characters agree at the measured rate");
assert.equal(Math.round(wordsForSeconds(60)), 120, "and the inverse agrees too");
assert.equal(secondsForWords(150, HADY_NARRATION_RATE), 60, "150 words is one minute at the show's own rate");

// The number that started this: a 280-word Layl script. It was 187 seconds at one rate and 112 at
// another; at the measured rate it is 140, which sits under the 180-second ceiling it is written against.
const layl = secondsForWords(280);
assert.ok(Math.abs(layl - 140) < 1, `280 words is ${layl.toFixed(1)}s at the measured rate`);
assert.ok(layl < 180, "and that is inside the Layl ceiling, which is the disagreement this fixed");

// ---- every reader takes its rate from the table ------------------------------------------------
assert.equal(NARRATION_CHARS_PER_SECOND, MEASURED_NARRATION_RATE.value, "the render budget reads the table");
assert.equal(NARRATION_WORDS_PER_MINUTE, MEASURED_NARRATION_RATE.wordsPerMinute, "so does the beat sheet");
assert.equal(wordsToSeconds(120), 60, "and its conversion goes through the table, not a literal");
assert.equal(hadyNarrationRate().value, 2.5, "the show keeps its own delivery");
assert.equal(hadyNarrationRate().wordsPerMinute, 150, "which the table states in the comparable unit");

// ---- the beat sheet's intent is the duration, so the words move, not the seconds ------------------
// Raising the rate must not shorten the show. Layl's five beats are set from the two-minute duration at
// the measured rate, and the top of the sheet is the narration cap the seeder enforces, so the two agree.
const LAYL_WORD_FLOOR = 200;
const LAYL_WORD_CEILING = 280;
const floorSeconds = secondsForWords(LAYL_WORD_FLOOR);
const ceilingSeconds = secondsForWords(LAYL_WORD_CEILING);
assert.ok(floorSeconds >= 100 && floorSeconds <= 100.5, `the sheet's floor is ${floorSeconds}s, and it must stay a hundred`);
assert.ok(ceilingSeconds >= 140 && ceilingSeconds <= 140.5, `the sheet's ceiling is ${ceilingSeconds}s, and it must stay a hundred and forty`);
assert.ok(ceilingSeconds < 180, "and the whole sheet stays inside the programme's three-minute ceiling");

// ---- and no fourth number appears anywhere -----------------------------------------------------
// A rate written as a literal in a fourth file is the defect coming back, so the whole codebase is
// walked for the two shapes that carried it: a words-per-minute constant and a words-per-second field.
const FORBIDDEN_RATE_LITERALS = ["NARRATION_WORDS_PER_MINUTE = 90", "NARRATION_CHARS_PER_SECOND = 11", "wordsPerSecond: 2.5"];

function walk(directory: string, found: string[] = []): string[] {
  for (const entry of readdirSync(directory)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (/\.(ts|tsx)$/.test(entry)) found.push(path);
  }
  return found;
}

const offenders: string[] = [];
for (const path of [...walk("scripts"), ...walk("src")]) {
  if (path.endsWith("scripts/tests/narration-rate.test.ts")) continue;
  // The table itself is where the numbers are allowed to be written down.
  if (path.endsWith("src/features/videos/services/narration-rate.ts")) continue;
  // The show's own config is the decision the table reads; it is the source, not a copy.
  if (path.endsWith("src/features/videos/shows/hady-show.ts")) continue;
  const source = stripComments(readFileSync(path, "utf8"));
  for (const literal of FORBIDDEN_RATE_LITERALS) {
    if (source.includes(literal)) offenders.push(`${path}: ${literal}`);
  }
}
assert.deepEqual(offenders, [], `a narration rate may only be written in the table; found:\n${offenders.join("\n")}`);

console.log("Narration rate: one table, two stated rates, and no reader holding its own.");
