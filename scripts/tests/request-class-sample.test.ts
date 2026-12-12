import assert from "node:assert/strict";
import { REQUEST_CLASS_SAMPLE_RATE, shouldSample } from "../../src/lib/request-class-sample";

// One in a hundred, decided by the random value rather than by a clock.
assert.equal(shouldSample(0), true);
assert.equal(shouldSample(0.009), true);
assert.equal(shouldSample(0.02), false);
assert.equal(shouldSample(0.999), false);
assert.equal(REQUEST_CLASS_SAMPLE_RATE, 100, "the rate is the write budget: 100k requests a day is 1k samples");

// A broken rate must not sample everything.
assert.equal(shouldSample(0.5, 0), false);
assert.equal(shouldSample(Number.NaN), false);

console.log("request-class-sample: one in a hundred, and a bad rate samples nothing rather than everything");
