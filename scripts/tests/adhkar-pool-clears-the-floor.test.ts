import assert from "node:assert/strict";

import { CURATED_ADHKAR_SOURCES, resolveAdhkarEntry } from "../../src/features/videos/data/curated-content";
import { estimatedNarrationClearsFloor } from "../../src/features/videos/services/render-duration";
import { AUTO_FILM_MIN_SECONDS } from "../../src/features/videos/services/video-auto-approval";

// The adhkar pool has to contain dhikr a film can actually be made from.
//
// On 2026-12-26 both adhkar slots were left empty, and the seeder said why in its own words:
// "3 eligible dhikr are shorter than the 25s media-gate floor; the slot is left empty rather than
// rendered into a refusal." Every curated dhikr already had a film, and what remained was too short
// to pass the media gate - so the slot had nothing it could film, and the day's two adhkar films
// became none. Nothing failed and nothing was red: the pool had quietly become unable to fill a slot.
//
// A dhikr that cannot clear the floor is not a fault in the renderer, so the check belongs here, on
// the pool itself, where somebody can see the shortage before a slot discovers it.
const pool = CURATED_ADHKAR_SOURCES.map((source) => resolveAdhkarEntry(source));

const onePass = pool
  .filter((entry) => estimatedNarrationClearsFloor(String(entry.text ?? ""), AUTO_FILM_MIN_SECONDS))
  .map((entry) => entry.id);

// Two, not one: the pool held NO dhikr that clears the floor in a single pass before this change.
// Sayyid al-Istighfar, which reads as the obvious candidate, carries a 176-character text in the
// curated entry (16 seconds), not the 286-character corpus version, so it does not clear it either.
// The two entries this PR adds are the first two the pool has ever had.
assert.ok(
  onePass.length >= 2,
  "the adhkar pool must hold at least two dhikr that clear the " + AUTO_FILM_MIN_SECONDS + "s floor in a single pass, " +
    "or an adhkar slot has nothing to film once those have films. Found " + onePass.length + ": " + onePass.join(", "),
);

// The two entries added on 2026-12-26 are the reason the number above is three rather than one, so
// they are asserted by name: an entry that stops resolving to its corpus text would drop the pool
// back to a single filmable dhikr without any other test noticing.
for (const id of ["curated-adhkar-morning-kingdom", "curated-adhkar-wellbeing"]) {
  const entry = pool.find((candidate) => candidate.id === id);
  assert.ok(entry, id + " must be in the adhkar pool");
  const text = String(entry?.text ?? "");
  assert.ok(text.length >= 275, id + " must resolve to its dhikr from the bundled adhkar data, not to an empty string");
  assert.ok(
    estimatedNarrationClearsFloor(text, AUTO_FILM_MIN_SECONDS),
    id + " clears the floor in a single pass, which is why it was added",
  );
}

console.log("adhkar-pool-clears-the-floor: ok (" + onePass.length + " dhikr clear the floor in one pass)");
