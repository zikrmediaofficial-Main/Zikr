/**
 * Every row declares its length class, and no row is written without one.
 *
 * On 2026-12-21 two finished 35-second films were refused four times each. The media gate's refusal named
 * its own defect: "35.3s long" against "25-30s (the row declares no length class, so the shorts envelope
 * applies)". The row had declined to say what it was, and the gate supplied a default; the default was
 * wrong, and it was wrong in the direction that costs a finished film.
 *
 * So the writer states the fact. This file pins three things:
 *   1. the declaration is decided by the short envelope of the row's own category - 135 for quran, 25-30
 *      for everything else - and an unknown length declares nothing;
 *   2. a declared-long film is measured against the long-form envelope, so a 35-second film approves on its
 *      true length instead of being trimmed to fit a band;
 *   3. the worker declares it once, before the row is written, and refuses a row it cannot classify.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  AUTO_FILM_MAX_SECONDS,
  QURAN_FILM_MAX_SECONDS,
  declaredLengthClass,
  evaluateAutoApproval,
  type AutoApprovalInput,
} from "../../src/features/videos/services/video-auto-approval";
import { MEDIA_MAX_LONG_FORM_SECONDS } from "../../src/features/videos/services/video-frame-diversity";

// --- the declaration itself ---

// The two films that were refused four times each, at their own measured lengths.
assert.equal(declaredLengthClass(35.3, "other"), "long", "a 35.3-second film is not a short");
assert.equal(declaredLengthClass(34.666667, "other"), "long", "and neither is a 34.7-second one");

assert.equal(declaredLengthClass(25, "other"), "short", "a 25-second film is a short");
assert.equal(declaredLengthClass(AUTO_FILM_MAX_SECONDS, "other"), "short", "and so is one at the top of the band");
assert.equal(declaredLengthClass(AUTO_FILM_MAX_SECONDS + 0.1, "other"), "long", "a tenth of a second past it is not");

// A quran film's short envelope is the 135 the render applies, not the 25-30 the shorts band does: the
// chapter's length is the surah's, and a 43-second chapter is not long-form.
assert.equal(declaredLengthClass(43.5, "quran"), "short", "a whole chapter inside 135 is not long-form");
assert.equal(declaredLengthClass(QURAN_FILM_MAX_SECONDS, "quran"), "short", "at exactly 135 it is still not");
assert.equal(declaredLengthClass(140, "quran"), "long", "past it, it is");
assert.equal(declaredLengthClass(285.048, "quran"), "long", "and Al-Jumu'ah at 285.048s is long-form");

// An unknown length is not a class. The writer refuses rather than letting the gate guess.
assert.equal(declaredLengthClass(0, "other"), null, "zero seconds is not a length");
assert.equal(declaredLengthClass(-3, "quran"), null, "nor is a negative one");
assert.equal(declaredLengthClass(Number.NaN, "other"), null, "nor is a number that is not a number");
assert.equal(declaredLengthClass(Number.POSITIVE_INFINITY, "other"), null, "nor is infinity");

// --- what the gate does with the declaration ---

const PASSING: AutoApprovalInput = {
  verses: { state: "match", detail: "no verse or hadith is claimed (type other); the row carries its body in textAr, 58 words" },
  audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/105"] },
  copy: {
    title: "اجعل التقنية خادمة للعبادة",
    description: "اجعل التقنية خادمة للعبادة. بقية الوصف هنا.",
    credit: "ZIKR",
    platforms: [{ platform: "youtube", limit: 5000 }, { platform: "tiktok", limit: 2200 }],
  },
  media: { seconds: 35.3, firstFrameLuma: 30.4, motionShare: 1 },
};

// The exact row that was refused until 2027-01-01: same numbers, and now it publishes. The owner's
// ruling - a film is not refused for its length, what renders publishes - means an undeclared film is
// measured and recorded, not refused, and the declaration only decides what the record says.
const undeclared = evaluateAutoApproval({ ...PASSING, media: { ...PASSING.media, lengthClass: "unknown" } });
assert.equal(undeclared.approved, true, "an undeclared 35.3-second film publishes at its own length");
assert.match(
  undeclared.record.gates.find((gate) => gate.id === "media")?.measured ?? "",
  /35\.3s/,
  "and its record still says how long it is",
);

const declared = evaluateAutoApproval({ ...PASSING, media: { ...PASSING.media, lengthClass: "long" } });
assert.equal(declared.approved, true, "the same film, declared long-form, approves on its true length");
const threshold = declared.record.gates.find((gate) => gate.id === "media")?.threshold ?? "";
// The envelope no longer refuses anything, so what the record keeps is the fact of the class, not a ceiling
// the film was measured against.
assert.match(threshold, /no length rule/, "and the record says length is a measurement, not a rule");
assert.match(threshold, /recorded as long-form/, "naming the class it was recorded with");
assert.equal(declaredLengthClass(35.3, "other"), "long", "which is the class the writer would have declared");

// --- the worker declares it once, before the row exists ---

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
const declarationIndex = worker.indexOf(
  "const lengthClass = declaredLengthClass(intendedSeconds, String(payload.category));",
);
assert.ok(declarationIndex > 0, "the writer declares the class");
// The insert writes the hash the film guard already checked (seedFilmHash), so the marker is that
// variable: the hash is computed once, and the question and the row cannot disagree about the film.
const insertIndex = worker.indexOf("film_hash: seedFilmHash,", declarationIndex);
assert.ok(insertIndex > declarationIndex, "before the row is written, not after");
const declaration = worker.slice(declarationIndex, worker.indexOf("if (!templateCatalog.candidates.length) {", declarationIndex));
assert.match(declaration, /if \(!lengthClass\) \{/, "an unclassifiable row is refused");
assert.match(declaration, /await recordSkip\(\{/, "and the refusal is recorded where the control centre reads it");
assert.match(declaration, /continue;/, "and the batch moves on");
assert.match(
  worker,
  /payload\.content = \{ \.\.\.boundContent, contentHash, sourceHash: sourceHashValue, longForm: lengthClass === "long" \};/,
  "the row carries the declaration into the database, so the gate never has to guess",
);

// The two episode seeders write rows outside that loop, and they declare the class the same way: an episode
// that says nothing is an episode the shorts envelope would refuse.
assert.match(
  worker,
  /const laylLengthClass = declaredLengthClass\(/,
  "the Layl episode writer declares the class",
);
assert.match(worker, /longForm: laylLengthClass === "long"/, "and writes it on the row");
assert.match(
  worker,
  /const hadyLengthClass = declaredLengthClass\(/,
  "the Hady episode writer declares the class",
);
assert.ok(
  (worker.match(/longForm: hadyLengthClass === "long"/g) ?? []).length >= 2,
  "and writes it on both the row and the payload its film_hash is taken from, so the two cannot disagree",
);

console.log(
  "length-class-declared: a 35.3-second film declares long-form, approves on its true length, and an unclassifiable row is never written",
);
