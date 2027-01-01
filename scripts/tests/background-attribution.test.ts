import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  backgroundAttribution,
  backgroundUsageIndex,
  parseBackgroundAttribution,
} from "../../src/features/videos/services/background-attribution";

// The plates library can only say "this plate was used in these films" if the film records which
// sequence it drew. It did not: the sequence, the family and the list of families passed over went to a
// log line and nowhere else. So the library could list 200 plates and not answer the one question that
// makes it a studio. This file pins the record, the parse and the join.

const sequence = { id: "adhkar-dusk", topic: "adhkar", family: "paper-cut", plateIds: ["set-03-town-gate", "set-02-town-street"] };

// ---- the renderer's record ---------------------------------------------------------------------------
const attribution = backgroundAttribution({
  sequence,
  family: "paper-cut",
  considered: [
    { family: "clay", reason: "too shallow: 2 plates for a film that needs 4" },
    { family: "paper-cut", reason: "eligible: 6 plates for a film that needs 4" },
  ],
  recordedAt: "2027-01-01T04:00:00.000Z",
});
assert.ok(attribution);
assert.equal(attribution.sequenceId, "adhkar-dusk");
assert.deepEqual(attribution.plateIds, ["set-03-town-gate", "set-02-town-street"], "every plate the film crossfaded");
assert.equal(attribution.considered.length, 2, "the reason the other family was passed over is kept");
assert.equal(attribution.recordedAt, "2027-01-01T04:00:00.000Z");

// A film that drew no sequence records nothing. An attribution naming a sequence it never drew would be
// a fact about a film that did not happen.
assert.equal(backgroundAttribution({ sequence: null }), null, "a flat or generated background carries no sequence");

// ---- reading it back ---------------------------------------------------------------------------------
assert.deepEqual(parseBackgroundAttribution(attribution), attribution, "what is written is what is read");
assert.equal(parseBackgroundAttribution(undefined), null, "no field is unknown, not unused");
assert.equal(parseBackgroundAttribution({ plateIds: ["x"] }), null, "a record with no sequence id is not an attribution");
assert.equal(parseBackgroundAttribution("adhkar-dusk"), null, "a bare string is not an attribution");

// ---- the join the library needs ----------------------------------------------------------------------
const usage = backgroundUsageIndex([
  { id: "film-a", content: { render: { background: attribution } } },
  { id: "film-b", content: { render: { background: { ...attribution, sequenceId: "quran-gate", plateIds: ["set-03-town-gate"], recordedAt: "2027-01-01T06:00:00.000Z" } } } },
  { id: "film-old", content: { render: { templateVersion: "v1" } } },
]);
assert.deepEqual(usage.bySequence.get("adhkar-dusk")?.filmIds, ["film-a"]);
assert.deepEqual(usage.bySequence.get("quran-gate")?.filmIds, ["film-b"]);
assert.deepEqual(
  usage.byPlate.get("set-03-town-gate")?.filmIds,
  ["film-a", "film-b"],
  "a plate shared by two sequences collects both films",
);
assert.equal(usage.byPlate.get("set-03-town-gate")?.lastUsedAt, "2027-01-01T06:00:00.000Z", "the newest use is the date");
assert.deepEqual(usage.unattributedFilmIds, ["film-old"], "a film with no record is reported as unknown, never as unused");

// ---- and the renderer actually writes it -------------------------------------------------------------
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(
  worker,
  /background: backgroundAttribution\(\{\s*sequence: backgroundSequence,\s*family: backgroundChoice\.family,\s*considered: backgroundChoice\.considered,/,
  "the render records the sequence, the family and the considered list on the film",
);

console.log("background-attribution: ok (a film records the plate it drew, and the library can trace it back)");
