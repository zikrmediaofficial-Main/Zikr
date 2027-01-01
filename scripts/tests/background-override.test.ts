import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  readBackgroundOverride,
  resolveBackgroundOverride,
} from "../../src/features/videos/services/background-override";
import { backgroundAttribution, parseBackgroundAttribution } from "../../src/features/videos/services/background-attribution";

// A person who has looked at the shelf and picked a plate for one film must get that plate, and the film
// must say a person chose it. Otherwise the trace shows the chooser's reasoning for a decision it never made.

const store = {
  version: 1,
  plates: [
    { id: "p1", family: "clay", topic: "adhkar", path: "a.jpg", cloudinary: null, licence: "owned", motionScore: 0.9 },
    { id: "p2", family: "clay", topic: "adhkar", path: "b.jpg", cloudinary: null, licence: "owned", motionScore: 0.8 },
    { id: "p3", family: "painted", topic: "quran", path: "c.jpg", cloudinary: null, licence: "owned", motionScore: 0.7 },
  ],
  sequences: [
    { id: "clay-night", topic: "adhkar", family: "clay", plateIds: ["p1", "p2"] },
    { id: "broken", topic: "adhkar", family: "clay", plateIds: ["p1", "gone"] },
    { id: "painted-dusk", topic: "quran", family: "painted", plateIds: ["p3"] },
  ],
} as never;

// ---- reading it off a row ---------------------------------------------------------------------------
assert.deepEqual(readBackgroundOverride({ sequenceId: "clay-night" }), { sequenceId: "clay-night", family: null, recordedAt: null, recordedBy: null });
assert.equal(readBackgroundOverride({}), null, "an empty override is no override");
assert.equal(readBackgroundOverride("clay-night"), null, "a bare string is not an override");
assert.equal(readBackgroundOverride({ sequenceId: 42 }), null, "a number is not a sequence id");

// ---- honouring it ------------------------------------------------------------------------------------
const bySequence = resolveBackgroundOverride(store, readBackgroundOverride({ sequenceId: "clay-night", recordedBy: "admin-1" }), { recordedAt: "2027-01-01T05:00:00.000Z" });
assert.ok(bySequence?.applied);
assert.equal(bySequence.sequence.id, "clay-night");
assert.equal(bySequence.family, "clay");
assert.deepEqual(bySequence.record, { kind: "sequence", requested: "clay-night", recordedAt: "2027-01-01T05:00:00.000Z", recordedBy: "admin-1" });

const byFamily = resolveBackgroundOverride(store, readBackgroundOverride({ family: "painted" }));
assert.ok(byFamily?.applied);
assert.equal(byFamily.sequence.id, "painted-dusk", "a family picks its first complete sequence");

// A choice that cannot be honoured is reported, never silently replaced.
const unknown = resolveBackgroundOverride(store, readBackgroundOverride({ sequenceId: "nope" }));
assert.equal(unknown?.applied, false);
assert.match(String((unknown as { reason: string }).reason), /holds no sequence called nope/);
const incomplete = resolveBackgroundOverride(store, readBackgroundOverride({ sequenceId: "broken" }));
assert.equal(incomplete?.applied, false);
assert.match(String((incomplete as { reason: string }).reason), /names plates the store does not hold: gone/);
assert.equal(resolveBackgroundOverride(store, null), null, "no override, nothing to resolve");

// ---- and the film records that it was a person's choice ----------------------------------------------
const record = backgroundAttribution({
  sequence: { id: "clay-night", topic: "adhkar", family: "clay", plateIds: ["p1", "p2"] },
  family: "clay",
  considered: [{ family: "override", reason: "a person chose sequence clay-night" }],
  override: bySequence && bySequence.applied ? bySequence.record : null,
  recordedAt: "2027-01-01T05:00:01.000Z",
});
assert.ok(record?.override);
assert.equal(record.override.kind, "sequence");
assert.equal(record.override.requested, "clay-night");
assert.equal(record.override.recordedBy, "admin-1");
assert.deepEqual(parseBackgroundAttribution(record), record, "the override survives the round trip");

const rejected = backgroundAttribution({
  sequence: { id: "painted-dusk", topic: "quran", family: "painted", plateIds: ["p3"] },
  family: "painted",
  considered: [],
  overrideRejected: "the store holds no sequence called nope",
});
assert.equal(rejected?.override, undefined, "a rejected choice is not recorded as a choice");
assert.match(String(rejected?.overrideRejected), /nope/, "and the rejection is on the film");

// ---- the renderer reads it before the chooser runs ----------------------------------------------------
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(worker, /const overrideRequest = readBackgroundOverride\(request\.content\?\.backgroundOverride\)/, "the row's override is read");
assert.match(worker, /const backgroundChoice = overrideResolution\?\.applied/, "and wins before the chooser");
assert.match(worker, /override: overrideResolution\?\.applied \? overrideResolution\.record : null/, "the film records it as a person's");

console.log("background-override: ok (a person's choice wins, and the film says it was theirs)");
