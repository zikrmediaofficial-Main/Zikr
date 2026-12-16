/**
 * A counter that reports zero must also report what it looked at.
 *
 * The worked example is real and cost a morning: /api/health reported
 * `snapshotFallbacks: 0` while /api/search answered from the bundled snapshot, because the
 * counter had exactly one caller and the failing path was not it. A zero with no denominator
 * is not evidence of health.
 *
 * This test asserts the shape that prevents it: the health payload carries the number of
 * attempts alongside the number of failures, and names the paths it covers, so a clean reading
 * cannot be mistaken for a covered one.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  hadithFallbackHealth,
  recordHadithReadAttempt,
  recordHadithSnapshotFallback,
  resetHadithFallbackHealth,
} from "../../src/features/hadith/services/hadith-fallback-health";

const source = readFileSync("src/features/hadith/services/hadith-fallback-health.ts", "utf8");
assert.match(source, /attempts/, "the counter must carry a denominator");
assert.match(source, /covers/, "the counter must name the paths it covers");

resetHadithFallbackHealth();
const clean = hadithFallbackHealth();
assert.equal(clean.snapshotFallbacks, 0);
assert.equal(clean.attempts, 0, "a clean reading with no attempts must say so, not imply health");
assert.match(clean.covers, /getHadithBook/);
assert.match(clean.covers, /searchHadith/);

const service = readFileSync("src/features/hadith/services/hadith.ts", "utf8");
const bookRead = service.split("async function getHadithBookImpl(")[1]?.split("async function getHadithByNumberImpl(")[0] ?? "";
// The body moved into searchHadithWithSource when the source became part of the answer;
// searchHadith is the wrapper that drops it. The claim is about the read, not the name.
const searchRead = service.split("async function searchHadithWithSource(")[1]?.split("export async function searchHadith(")[0] ?? "";
assert.match(bookRead, /recordHadithReadAttempt\(\);\s*const dbBooks = await readSupabase/, "the book attempt is recorded before its first read");
assert.match(searchRead, /recordHadithReadAttempt\(\);\s*const dbHadiths = await readSupabase/, "the search attempt is recorded before its read");
assert.match(searchRead, /if \(offlineMatches.length > 0\) \{\s*recordHadithSnapshotFallback\(/, "the search snapshot branch itself is counted");

recordHadithReadAttempt();
const afterAttempt = hadithFallbackHealth();
assert.equal(afterAttempt.attempts, 1, "an attempt is counted even when nothing falls back");
assert.equal(afterAttempt.snapshotFallbacks, 0, "and the failure count stays at zero");

recordHadithSnapshotFallback("search", "test");
const afterFallback = hadithFallbackHealth();
assert.equal(afterFallback.snapshotFallbacks, 1);
assert.equal(afterFallback.lastSnapshotFallback?.book, "search");
resetHadithFallbackHealth();

console.log("instrument-reports-its-denominator: ok");
