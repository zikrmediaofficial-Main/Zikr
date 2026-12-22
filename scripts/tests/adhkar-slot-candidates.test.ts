import assert from "node:assert/strict";
import { adhkarSlotCandidates, pickAdhkarSlotIndex } from "../../src/features/videos/data/curated-content";

// Rule: one rotation, so the pick and the walk cannot disagree.
//
// The seeder no longer takes the head of the rotation blindly: a dhikr that already has a film is
// skipped and the slot takes the next one. That walk reads the same order the pick reads, and these
// assertions are what keep the two from drifting apart.
const POOL = [
  { id: "curated-a", timeOfDay: "any" },
  { id: "curated-b", timeOfDay: "morning" },
  { id: "curated-c", timeOfDay: "evening" },
  { id: "curated-d", timeOfDay: "any" },
  { id: "curated-e", timeOfDay: "morning" },
];

// 1. THE HEAD IS THE PICK. Every day and slot: the first candidate is what pickAdhkarSlotIndex returns.
for (let day = 0; day < 40; day += 1) {
  for (let slot = 0; slot < 4; slot += 1) {
    for (const when of ["morning", "evening", "general"] as const) {
      const candidates = adhkarSlotCandidates(POOL, day, slot, when);
      assert.equal(
        pickAdhkarSlotIndex(POOL, day, slot, when),
        candidates[0],
        `day ${day} slot ${slot} ${when}: the pick must be the head of the walk`,
      );
    }
  }
}

// 2. THE WALK COVERS THE ELIGIBLE POOL ONCE, in rotation order, so a filmed dhikr can always be
//    stepped over without the walk landing on the same entry twice or missing one.
{
  const candidates = adhkarSlotCandidates(POOL, 18, 2, "morning");
  assert.equal(candidates.length, 4, "morning: any + morning entries, and not the evening one");
  assert.deepEqual([...candidates].sort((a, b) => a - b), [0, 1, 3, 4]);
  assert.equal(new Set(candidates).size, candidates.length, "no entry appears twice");
  // The order is the rotation: consecutive entries in the pool order, wrapping.
  const order = candidates.map((index) => POOL[index].id);
  const rotated = ["curated-a", "curated-b", "curated-d", "curated-e"];
  const start = rotated.indexOf(order[0]);
  assert.deepEqual(order, [...rotated.slice(start), ...rotated.slice(0, start)]);
}

// 3. THE TIME OF DAY IS HONOURED, in the walk as in the pick: a morning slot may not open on an
//    evening-only dhikr, which is the defect adhkar-morning:11 carried into a film.
{
  for (const index of adhkarSlotCandidates(POOL, 3, 1, "morning")) {
    assert.notEqual(POOL[index].id, "curated-c", "a morning walk must not offer the evening entry");
  }
  assert.deepEqual(adhkarSlotCandidates(POOL, 0, 0, "general").sort((a, b) => a - b), [0, 1, 2, 3, 4]);
}

// 4. A NEGATIVE DAY OR SLOT IS A POSITION, NOT AN OFFSET. It must not index out of the array.
{
  for (const [day, slot] of [[-1, 0], [0, -3], [-7, -9]] as const) {
    const candidates = adhkarSlotCandidates(POOL, day, slot, "general");
    assert.equal(candidates.length, POOL.length);
    for (const index of candidates) assert.ok(index >= 0 && index < POOL.length);
  }
}

// 5. A SLOT WITH NO ELIGIBLE SOURCE FAILS rather than falling back to an unrelated dhikr.
{
  assert.throws(
    () => adhkarSlotCandidates([{ id: "only-evening", timeOfDay: "evening" }], 1, 1, "morning"),
    /No adhkar source is eligible/,
  );
}

console.log("adhkar-slot-candidates: ok");
