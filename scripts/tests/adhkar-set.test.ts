import assert from "node:assert/strict";
import { adhkarData } from "../../src/features/adhkar/data/adhkar-data";
import {
  ADHKAR_SET_MAX_REPETITIONS,
  adhkarLongFormItems,
  adhkarSetNarration,
  adhkarSetSegmentRepetitions,
} from "../../src/features/videos/services/adhkar-repetition";
import { estimatedNarrationSeconds } from "../../src/features/videos/services/render-duration";

// A set film walks a whole sitting. The cap is what stops the two hundred-count dhikr turning a daily
// film into a twenty-four minute one: the audio says each dhikr up to five times, and the card shows
// the count the dhikr states. Nothing is invented - the count is the dhikr's own.

assert.equal(ADHKAR_SET_MAX_REPETITIONS, 5);
assert.equal(adhkarSetSegmentRepetitions(100), 5, "a hundred-count dhikr is said five times in a set");
assert.equal(adhkarSetSegmentRepetitions(33), 5, "thirty-three is capped too, and that is the cost of one cap");
assert.equal(adhkarSetSegmentRepetitions(3), 3, "a three-count dhikr keeps its three");
assert.equal(adhkarSetSegmentRepetitions(1), 1);
assert.equal(adhkarSetSegmentRepetitions(null), 1, "no stated count means said once");

// The morning sitting, at its own counts, capped.
const morning = adhkarData.morning.items;
const set = adhkarSetNarration(morning);
assert.equal(set.segments, morning.length, "every dhikr of the sitting is in the film, in order");
const setSeconds = estimatedNarrationSeconds(set.text);
assert.ok(setSeconds < 300, `the capped morning sitting must fit a daily film, and it runs ${setSeconds.toFixed(0)}s`);
assert.ok(setSeconds > 25, "and it must still clear the media gate's floor");

// Uncapped, the same sitting is the 24-minute film the cap exists to prevent.
const uncapped = morning
  .map((item) => item.text.repeat(Math.max(1, Math.trunc(Number(item.count) || 1))))
  .join(" … ");
assert.ok(estimatedNarrationSeconds(uncapped) > 1000, "without the cap the morning sitting runs over twenty minutes");

// The two dhikr that can carry a long film on their own are named by the data, not by a list.
const longForm = adhkarLongFormItems(morning);
assert.equal(longForm.length, 2, "the morning sitting has exactly two dhikr that carry a long film at their own count");

console.log("adhkar-set: ok");
