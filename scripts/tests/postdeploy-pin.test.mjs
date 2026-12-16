/**
 * The decision table for "which deploy am I judging", which is the race the separate load check
 * would otherwise lose. Only `pinned` permits a sweep, and only `pinned` permits a rollback;
 * `superseded` means the site moved on and there is nothing here to judge; `unknown` means the
 * target could not be read, which is not evidence of either.
 */
import assert from "node:assert/strict";
import { describePin, pinState, PIN_STATES } from "../postdeploy-pin.mjs";

const A = { sha: "aaaaaaaaaaaaaaaa", publicVersionId: "pub-1", adminVersionId: "adm-1" };
const B = { sha: "bbbbbbbbbbbbbbbb", publicVersionId: "pub-2", adminVersionId: "adm-2" };

assert.deepEqual([...PIN_STATES].sort(), ["pinned", "superseded", "unknown"]);

// The site is serving the pair this check was started for.
assert.equal(pinState(A, { ...A }), "pinned");

// The site moved on: a newer commit, either Worker's version changed, or both.
assert.equal(pinState(A, B), "superseded");
assert.equal(pinState(A, { ...A, publicVersionId: "pub-2" }), "superseded");
assert.equal(pinState(A, { ...A, adminVersionId: "adm-2" }), "superseded");

// Half a record is not a target.
assert.equal(pinState({ ...A, adminVersionId: "" }, A), "unknown");
assert.equal(pinState(A, { ...A, publicVersionId: "" }), "unknown");

// Nothing recorded, or nothing readable, is unknown rather than a pass.
assert.equal(pinState(null, A), "unknown");
assert.equal(pinState(A, null), "unknown");
assert.equal(pinState(null, null), "unknown");

// The human sentence says which case it is, and never claims a judgement it did not make.
assert.match(describePin(A, A, "pinned"), /Judging aaaaaaaa/);
assert.match(describePin(A, B, "superseded"), /Nothing is judged and nothing is rolled back/);
assert.match(describePin(A, null, "unknown"), /must not report on it/);

console.log("postdeploy-pin: all cases pass");
