/**
 * The background store: a plate is admitted by its score, and a topic is covered by sequences.
 *
 * The store exists because a flat plate is worse than a missing one - the render picks at random, so one
 * 20% plate in ten turns a tenth of the films back into frozen cards. These tests hold the two rules that
 * keep that from happening: nothing under the floor is usable, and coverage is counted in sequences
 * because that is what a 30-second film actually asks for.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  BACKGROUND_MOTION_FLOOR,
  pickSequence,
  plateIsUsable,
  sequenceIsUsable,
  topicCoverage,
  usableSequencesForTopic,
  type BackgroundStore,
} from "../../src/features/videos/services/background-store";

const store = JSON.parse(readFileSync("src/features/videos/data/background-store.json", "utf8")) as BackgroundStore;

function main() {
  assert.ok(store.plates.length >= 9, "the store holds the plates we measured");
  for (const plate of store.plates) {
    if (plate.motionScore < BACKGROUND_MOTION_FLOOR) {
      assert.equal(plateIsUsable(plate), false, `${plate.id} is under the floor and must not be usable`);
    } else {
      assert.equal(plateIsUsable(plate), true, `${plate.id} scores ${plate.motionScore} and carries a licence`);
    }
  }
  // The two clay plates that measured under the floor - set-06-rock-interior and set-07-open-sky - were
  // carried in the store anyway, so a pick could land on a plate that scores zero, which is exactly the
  // flat-plate case the floor exists to prevent. The store is now emitted from the catalogue and refuses
  // anything under the floor at emit time, so the assertion is that none is left rather than that two are.
  const flat = store.plates.filter((plate) => plate.motionScore < BACKGROUND_MOTION_FLOOR).map((plate) => plate.id);
  assert.equal(flat.length, 0, "no plate under the floor may be in the store at all");
  for (const sequence of store.sequences) {
    for (const id of sequence.plateIds) {
      assert.ok(!flat.includes(id), `${sequence.id} uses a plate that does not move: ${id}`);
    }
  }

  for (const sequence of store.sequences) {
    assert.equal(sequenceIsUsable(store, sequence), true, `${sequence.id} must be usable`);
    assert.ok(sequence.plateIds.length >= 2, `${sequence.id} needs more than one plate to carry a film`);
  }
  const coverage = topicCoverage(store);
  assert.ok(coverage.length >= 3, "at least three topics are populated");
  for (const entry of coverage) assert.ok(entry.sequences > 0, `${entry.topic} has no usable sequence`);

  const withFlat = { ...store, sequences: [{ id: "bad", topic: "quran", plateIds: ["set-07-open-sky", "set-01-night-sea"] }] };
  assert.equal(sequenceIsUsable(withFlat as BackgroundStore, withFlat.sequences[0]), false);
  assert.equal(usableSequencesForTopic(withFlat as BackgroundStore, "quran").length, 0);

  assert.equal(plateIsUsable({ id: "x", topic: "quran", path: "public/x.png", cloudinary: null, licence: "  ", motionScore: 1 }), false);

  const a = pickSequence(store, "adhkar", "video-1");
  const b = pickSequence(store, "adhkar", "video-1");
  assert.deepEqual(a, b);
  assert.ok(a !== null);
  // kids and general used to have no sequence at all, so every film of those topics fell back to the old
  // background path. Both are covered now, and a topic nobody wrote a sequence for still returns null -
  // which is the signal the render reads as "keep the old background", not as "pick anything".
  assert.ok(pickSequence(store, "kids", "video-1") !== null, "kids is covered");
  assert.ok(pickSequence(store, "general", "video-1") !== null, "general is covered");
  assert.equal(pickSequence(store, "a-topic-nobody-covered", "video-1"), null);

  // The render picks from this store by topic, and a topic with no sequence keeps the old background path
  // rather than falling back to a flat plate. Both are asserted against the worker's own source, because
  // the wiring is the part that turns "the films use it" from a claim into a fact.
  const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
  assert.match(worker, /pickSequence\(loadBackgroundStore\(\), backgroundTopicFor\(request\), request\.id\)/, "the render picks a sequence for the request's topic");
  assert.match(worker, /background sequence \$\{backgroundSequence\.id\} for \$\{request\.id\}: \$\{backgroundSequence\.plateIds\.join\(", "\)\}/, "and logs which sequence and which plates it used");
  assert.match(worker, /: aiVideoPath \|\| \(\s*storyboard\s*\?/, "a topic with no sequence keeps the existing background path");

  console.log(`background-store: ${store.plates.length} plates, ${store.sequences.length} sequences, coverage ${coverage.map((entry) => `${entry.topic}:${entry.sequences}`).join(" ")}`);
}

main();
