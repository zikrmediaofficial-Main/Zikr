import assert from "node:assert/strict";

import {
  SERVER_AUTH_MARKER_ID,
  parseServerAuthIdentity,
  serializeServerAuthIdentity,
} from "../../src/lib/auth/server-auth-marker";

const ID = "3f6c1c2e-0a4b-4c1d-9e2f-7a8b9c0d1e2f";

assert.equal(SERVER_AUTH_MARKER_ID, "zikr-server-auth");

// A marker round-trips.
const identity = { id: ID, email: "admin@zikrmediaofficial.dpdns.org", isAdmin: true };
assert.deepEqual(parseServerAuthIdentity(serializeServerAuthIdentity(identity)), identity);

// Anything malformed is null, so the caller reads the session itself rather than trusting a guess.
assert.equal(parseServerAuthIdentity(null), null);
assert.equal(parseServerAuthIdentity(""), null);
assert.equal(parseServerAuthIdentity("not json"), null);
assert.equal(parseServerAuthIdentity("{}"), null);
assert.equal(parseServerAuthIdentity(JSON.stringify({ id: "admin" })), null);
assert.equal(parseServerAuthIdentity(JSON.stringify({ id: ID })).isAdmin, false, "an unstated role is not an admin");
assert.equal(parseServerAuthIdentity(JSON.stringify({ id: ID, email: "  " })).email, null);
assert.equal(parseServerAuthIdentity(JSON.stringify({ id: ID, isAdmin: "true" })).isAdmin, false, "only a boolean true grants admin");
