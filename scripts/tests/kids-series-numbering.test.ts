import assert from "node:assert/strict";
import { highestKidsEpisodeSequence, nextKidsEpisodeSequence } from "../../src/features/videos/services/kids-series-numbering";

// The record wins over the plan: with twelve episodes published, the next one is thirteen, even if
// the plan (days since launch times slots per day) would have said seven.
assert.equal(nextKidsEpisodeSequence(12, 7), 13);
// A series with nothing published yet seeds from the plan.
assert.equal(nextKidsEpisodeSequence(null, 1), 1);
assert.equal(nextKidsEpisodeSequence(0, 4), 4);
assert.equal(nextKidsEpisodeSequence(undefined, 0), 1);

assert.equal(highestKidsEpisodeSequence([{ content: { factorySequence: 3 } }, { content: { factorySequence: 9 } }, { content: { factorySequence: 5 } }]), 9);
assert.equal(highestKidsEpisodeSequence([{ content: {} }, { content: null }, {}, { content: { factorySequence: "nope" } }]), null);
assert.equal(highestKidsEpisodeSequence([]), null);

console.log("kids-series-numbering: all checks passed");
