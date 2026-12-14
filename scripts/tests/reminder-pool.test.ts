import assert from "node:assert/strict";
import { pickUnusedReminder } from "../../src/features/videos/services/reminder-pool";

// The reminder pool is six texts and the worker makes one per slot per day, so it runs out. These cases
// pin the behaviour that replaced "pick by rotation and let the unique hash refuse the row".

const pool = ["a", "b", "c", "d", "e", "f"];

// Nothing used: the rotation offset still decides where to start.
assert.deepEqual(pickUnusedReminder(pool, 0, new Set()), { text: "a", index: 0 });
assert.deepEqual(pickUnusedReminder(pool, 3, new Set()), { text: "d", index: 3 });

// The first text is used, so it takes the next one in rotation order rather than the same text again.
assert.deepEqual(pickUnusedReminder(pool, 0, new Set(["a"])), { text: "b", index: 1 });

// It wraps: offset at the end with the last text used comes back around to the first unused one.
assert.deepEqual(pickUnusedReminder(pool, 5, new Set(["f"])), { text: "a", index: 0 });

// It skips a run of used texts in the middle.
assert.deepEqual(pickUnusedReminder(pool, 1, new Set(["b", "c", "d"])), { text: "e", index: 4 });

// Exhausted is null, not a silent repeat: the caller has to say the pool is empty.
assert.equal(pickUnusedReminder(pool, 0, new Set(pool)), null);

// An empty pool is the same answer as an exhausted one.
assert.equal(pickUnusedReminder([], 2, new Set()), null);

// A negative or fractional offset cannot produce a negative index.
assert.deepEqual(pickUnusedReminder(pool, -1, new Set()), { text: "f", index: 5 });
assert.deepEqual(pickUnusedReminder(pool, 2.7, new Set()), { text: "c", index: 2 });

console.log("reminder pool: rotation, skip-used, wrap and exhaustion passed.");
