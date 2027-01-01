import assert from "node:assert/strict";
import { ADHKAR_SOURCE_REUSE_DAYS, pickAdhkarWithReuse } from "../../src/features/videos/services/adhkar-reuse";

// The rule the owner set on 30 December 2026: the adhkar pool is small, the channel wants two films
// a day, and a repeat three weeks old is invisible while yesterday's is glaring. So a dhikr with no
// film wins; when every dhikr has one, the slot takes the one that has rested longest, and only if it
// has rested at least the window. An empty slot is the last resort.

const day = (n: number) => new Date(Date.UTC(2026, 11, 30 + n, 6, 0, 0)).toISOString();
const now = new Date("2026-12-30T06:00:00.000Z");

const pool = [
  { id: "a", text: "ذكر أ" },
  { id: "b", text: "ذكر ب" },
  { id: "c", text: "ذكر ج" },
];
const hash = (row: { id: string }) => "hash-" + row.id;
const repetitionsFor = () => ({ fits: true as const, repetitions: 3, seconds: 27, statedCount: 3 });
const candidates = [0, 1, 2];

// ---- a dhikr with no film always wins -----------------------------------------------------------
const none = pickAdhkarWithReuse(pool, candidates, { filmHash: hash, filmedAt: new Map(), repetitionsFor, now });
assert.equal(none.row?.id, "a", "with nothing filmed, the rotation's first candidate is taken");
assert.equal(none.reusedDays, null);
assert.equal(none.filmedAtHead, 0);

const oneFilmed = pickAdhkarWithReuse(pool, candidates, {
  filmHash: hash,
  filmedAt: new Map([["hash-a", day(-2)]]),
  repetitionsFor,
  now,
});
assert.equal(oneFilmed.row?.id, "b", "an unfilmed dhikr is taken before any repeat");
assert.equal(oneFilmed.filmedAtHead, 1);

// ---- every dhikr filmed: the one that rested longest --------------------------------------------
const allFilmed = pickAdhkarWithReuse(pool, candidates, {
  filmHash: hash,
  filmedAt: new Map([["hash-a", day(-3)], ["hash-b", day(-40)], ["hash-c", day(-9)]]),
  repetitionsFor,
  now,
});
assert.equal(allFilmed.row?.id, "b", "the oldest film is chosen, not the last one used");
assert.equal(allFilmed.reusedDays, 40, "and the record says how long it rested");

// ---- inside the window, the slot stays empty ----------------------------------------------------
const tooSoon = pickAdhkarWithReuse(pool, candidates, {
  filmHash: hash,
  filmedAt: new Map([["hash-a", day(-1)], ["hash-b", day(-3)], ["hash-c", day(-13)]]),
  repetitionsFor,
  now,
});
assert.equal(tooSoon.row, undefined, `nothing filmed within ${ADHKAR_SOURCE_REUSE_DAYS} days may be refilmed`);
assert.equal(tooSoon.reusedDays, null);

// ---- the boundary is the window, not a day either side -------------------------------------------
const exactly = pickAdhkarWithReuse(pool, candidates, {
  filmHash: hash,
  filmedAt: new Map([["hash-a", day(-13)], ["hash-b", day(-14)], ["hash-c", day(-2)]]),
  repetitionsFor,
  now,
});
assert.equal(exactly.row?.id, "b", "fourteen days is enough");
assert.equal(exactly.reusedDays, ADHKAR_SOURCE_REUSE_DAYS);

// ---- a dhikr too short for the floor is never chosen, filmed or not -------------------------------
const shortPool = [
  { id: "a", text: "قصير" },
  { id: "b", text: "طويل" },
];
const withShort = pickAdhkarWithReuse(shortPool, [0, 1], {
  filmHash: hash,
  filmedAt: new Map(),
  repetitionsFor: (row: { id: string }) =>
    row.id === "a"
      ? ({ fits: false as const, reason: "no-stated-count" as const, statedCount: 1, shortestSeconds: 4.5, longestSeconds: 4.5 })
      : ({ fits: true as const, repetitions: 2, seconds: 27, statedCount: 2 }),
  now,
});
assert.equal(withShort.row?.id, "b", "a dhikr that cannot clear the floor is skipped, not filmed into a refusal");
assert.equal(withShort.tooShortForFloor, 1);
assert.equal(withShort.refusals["no-stated-count"], 1, "the slot records which side of the window the dhikr fell off");

// ---- a pool where everything is either filmed or too short leaves the slot empty ------------------
const dead = pickAdhkarWithReuse(shortPool, [0, 1], {
  filmHash: hash,
  filmedAt: new Map([["hash-b", day(-90)]]),
  repetitionsFor: (row: { id: string }) =>
    row.id === "a"
      ? ({ fits: false as const, reason: "no-stated-count" as const, statedCount: 1, shortestSeconds: 4.5, longestSeconds: 4.5 })
      : ({ fits: true as const, repetitions: 2, seconds: 27, statedCount: 2 }),
  now,
});
assert.equal(dead.row?.id, "b", "a ninety-day-old film is better than an empty slot");
assert.equal(dead.reusedDays, 90);

console.log("adhkar-reuse: ok");
