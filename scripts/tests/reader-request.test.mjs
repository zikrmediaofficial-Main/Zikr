// A rate on our own cache plumbing is not a rate on readers.
//
// The zone logs the Worker's caches.default.match() as its own request. On 2026-12-19 between
// 09:38Z and 10:11Z every one of the zone's 359 x 504 was one of those internal rows, with no user
// agent, while no reader request returned 504 at all. A guard that counts them reports the cache
// doing its job as a failing site - and the user-agent exclusion cannot help, because the row that
// fails is the internal call rather than the warm's own request.
import assert from "node:assert/strict";

import { isReaderRequest } from "../lib/reader-request.mjs";

assert.equal(isReaderRequest({ requestSource: "eyeball" }), true, "a client request is a reader request");
assert.equal(isReaderRequest({ requestSource: "edgeWorkerCacheAPI" }), false, "the Worker's cache lookup is not");
assert.equal(isReaderRequest({ requestSource: "edgeWorkerFetch" }), false, "a Worker fetch to our own host is not");
assert.equal(isReaderRequest({ requestSource: "earlyHintsCache" }), false, "an Early Hints lookup is not");
assert.equal(isReaderRequest({}), true, "a row without the dimension predates it and is a client request");
assert.equal(isReaderRequest({ requestSource: "" }), true, "an empty source is not a source");

console.log("reader-request: ok - only eyeball rows count as a reader's request");
