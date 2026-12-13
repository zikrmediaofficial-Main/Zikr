import assert from "node:assert/strict";
import { CONTESTED_SHARE_LIMIT, TOLERANCE, judgeElement, judgePageDelta } from "../../scripts/contrast-instruments.mjs";

/**
 * The numbers here are the ones the sweep actually produced on 2026-12-12, so this test is a
 * record of the instrument's behaviour rather than a fixture someone invented.
 */

// 1. The two worked examples, both on identical text with the same colour pair.
assert.equal(judgeElement({ computed: 4.75, pixels: 4.36 }), "contested", "4.75 vs 4.36 is a 0.39 spread and must be contested");
assert.equal(judgeElement({ computed: 4.8, pixels: 4.45 }), "contested", "4.80 vs 4.45 is a 0.35 spread and must be contested");
assert.equal(TOLERANCE < 0.35, true, "the tolerance must sit below the narrowest spread the sweep has recorded, or the worst disagreement is called agreement");

// 2. Readings that agree are not contested, and a missing reading cannot be trusted.
assert.equal(judgeElement({ computed: 7.2, pixels: 7.1 }), "agrees");
assert.equal(judgeElement({ computed: 7.2, pixels: 6.6 }), "contested");
assert.equal(judgeElement({ computed: 7.2 }), "contested", "one reading is not an agreement");

// 3. The "/" case: 7 -> 9 below the floor with 2 contested elements is not a regression.
assert.deepEqual(
  judgePageDelta({ beforeBelow: 7, below: 9, contested: 2, elements: 187 }),
  { verdict: "within-tolerance", delta: 2, contested: 2 },
  "a gain no larger than the contested count cannot be attributed to the branch",
);

// 4. A gain larger than the contested count is a regression.
assert.equal(judgePageDelta({ beforeBelow: 7, below: 12, contested: 2, elements: 187 }).verdict, "regression");

// 5. A page where most elements are contested cannot be judged at all, however small the delta.
assert.equal(
  judgePageDelta({ beforeBelow: 0, below: 1, contested: 60, elements: 200 }).verdict,
  "contested",
  "60 of 200 contested is above the " + CONTESTED_SHARE_LIMIT + " limit",
);

// 6. Holding or improving is never a regression.
assert.equal(judgePageDelta({ beforeBelow: 5, below: 5, contested: 0, elements: 100 }).verdict, "same");
assert.equal(judgePageDelta({ beforeBelow: 5, below: 3, contested: 9, elements: 100 }).verdict, "better");

// 7. A page with no contested elements and any gain fails, which is the old behaviour kept.
assert.equal(judgePageDelta({ beforeBelow: 0, below: 1, contested: 0, elements: 100 }).verdict, "regression");

console.log("contrast-instruments: ok (tolerance " + TOLERANCE + ", contested limit " + CONTESTED_SHARE_LIMIT + ", both recorded spreads contested)");
