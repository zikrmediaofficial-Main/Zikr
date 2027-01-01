import assert from "node:assert/strict";
import { resolveTestConcurrency, TEST_CONCURRENT_LIMIT } from "../run-tests.mjs";

assert.equal(resolveTestConcurrency("1", 16), 1);
assert.equal(resolveTestConcurrency("4", 16), 4);
assert.equal(resolveTestConcurrency("32", 16), TEST_CONCURRENT_LIMIT);
assert.equal(resolveTestConcurrency("32", 2), 2);
assert.equal(resolveTestConcurrency("not-a-number", 16), 4);
assert.equal(resolveTestConcurrency("0", 16), 1);

console.log("run-tests concurrency: bounded worker limit passed");
