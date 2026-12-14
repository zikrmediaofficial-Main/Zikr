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
assert.ok(clean.covers.length > 40, "the covered paths must be named, not implied");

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
