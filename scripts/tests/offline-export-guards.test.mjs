/**
 * Both offline-pack guards, proven to fail on the inputs they exist for.
 *
 * The two bad inputs are the ones that actually happened on 2026-12-19:
 *   - a 100,763,092-byte hadith.json, which broke every Cloudflare build;
 *   - a 2,964-row hadith.json for a corpus of 36,296 published hadiths, which shipped for two
 *     weeks because it was small enough for every size check ever written.
 * Each assertion below fails on its own bad input before passing on the good one, so a guard that
 * stops working goes red here rather than in a deploy.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_DATASET_BYTES,
  PLATFORM_FILE_CEILING_BYTES,
  assertDatasetWithinSizeCeiling,
  assertPackComplete,
  formatBytes,
} from "../lib/offline-export-guards.mjs";

const REAL_OVERSIZED_BYTES = 100_763_092;
const REAL_SHORT_ROWS = 2_964;
const PUBLISHED_HADITHS = 36_296;

test("the size guard rejects the file that broke the deploy", () => {
  assert.ok(REAL_OVERSIZED_BYTES > PLATFORM_FILE_CEILING_BYTES);
  assert.throws(
    () => assertDatasetWithinSizeCeiling("hadith", REAL_OVERSIZED_BYTES),
    /exceeds the 20\.0 MiB per-file ceiling/,
  );
});

test("the size guard passes a file of the size the pack used to be", () => {
  assert.doesNotThrow(() => assertDatasetWithinSizeCeiling("hadith", 13_689_192));
});

test("the size guard fails when it cannot measure the file", () => {
  assert.throws(() => assertDatasetWithinSizeCeiling("hadith", Number.NaN), /could not measure/);
  assert.throws(() => assertDatasetWithinSizeCeiling("hadith", undefined), /could not measure/);
});

test("the completeness guard rejects the 2,964-row pack", () => {
  assert.throws(
    () => assertPackComplete("hadiths", REAL_SHORT_ROWS, PUBLISHED_HADITHS),
    /exported 2964 rows but the database holds 36296/,
  );
});

test("the completeness guard passes the complete corpus", () => {
  assert.doesNotThrow(() => assertPackComplete("hadiths", PUBLISHED_HADITHS, PUBLISHED_HADITHS));
});

test("the completeness guard fails rather than skipping when the count is unreadable", () => {
  assert.throws(() => assertPackComplete("hadiths", PUBLISHED_HADITHS, null), /could not read the expected row count/);
  assert.throws(() => assertPackComplete("hadiths", PUBLISHED_HADITHS, undefined), /could not read the expected row count/);
});

test("the guards name sizes the way a person reads them", () => {
  assert.equal(formatBytes(MAX_DATASET_BYTES), "20.0 MiB");
  assert.equal(formatBytes(REAL_OVERSIZED_BYTES), "96.1 MiB");
});
