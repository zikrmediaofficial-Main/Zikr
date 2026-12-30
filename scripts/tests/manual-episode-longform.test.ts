import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { manualEpisodeLongForm } from "../../src/features/social/services/manual-episode-placement";

// The length class of a manually placed film.
//
// The defect: content.longForm is written by the studio route (create/route.ts:787), by the worker
// (template-video-automation.ts:4796) and by the two programmes - and never by
// manual-episode-placement.ts, which calls createVideoGenerationRequest directly. So a several-minute
// episode placed by hand carried no class, and renderLengthClass reads an absent key as "unknown" and
// measures the film against the STRICTER envelope: a 200-second episode failing a 135-second limit
// nobody applied to it.
//
// Both halves are proven here: a long film says long, a short one says short, and a placement with no
// measured duration is refused by name rather than defaulted.

// RED, the case that produced this: episodes of several minutes.
assert.equal(manualEpisodeLongForm(300), true, "a five-minute film is long-form");
assert.equal(manualEpisodeLongForm(230.773), true, "and so is the 230.773-second one on the row");
assert.equal(manualEpisodeLongForm(54), true, "a 54-second film is long-form too - the envelope is 30 seconds");

// GREEN: the other side of the same rule, so the flag is not simply always true.
assert.equal(manualEpisodeLongForm(12), false, "a twelve-second film is not long-form");
assert.equal(manualEpisodeLongForm(30), false, "exactly at the 30-second envelope is still short");
assert.equal(manualEpisodeLongForm(31), true, "one second over it is long");

// RED: no usable duration refuses by name. It must not answer false - false and absent are the same
// lie in different words, and absent is what caused this.
for (const value of [undefined, null, "", "not a number", 0, -5, Number.NaN]) {
  assert.throws(
    () => manualEpisodeLongForm(value),
    /durationSeconds is missing or not a positive number/,
    `a placement with ${String(value)} must refuse rather than default`,
  );
}

// THE WIRING, pinned: the writer states the class, and it states it from the measured duration rather
// than from an estimate it does not have.
const source = readFileSync("src/features/social/services/manual-episode-placement.ts", "utf8");
assert.match(
  source,
  /longForm: manualEpisodeLongForm\(placement\.durationSeconds\)/,
  "the placement writer sets longForm from the placement's own duration",
);
assert.ok(
  !/longForm:\s*false/.test(source),
  "and never writes a default false",
);
const classAt = source.indexOf("longForm: manualEpisodeLongForm(");
const writeAt = source.indexOf("await createVideoGenerationRequest({");
const durationAt = source.indexOf("durationSeconds: Math.round(Number(placement.durationSeconds)");
const approverAt = source.indexOf("approvedBy: placement.approver");
assert.ok(writeAt > 0, "the writer still writes the request");
assert.ok(
  classAt > durationAt && classAt < approverAt,
  "the class is a field of the document that is written, next to the duration it is derived from",
);

console.log("manual episode length class: long states long, short states short, no duration refuses");
