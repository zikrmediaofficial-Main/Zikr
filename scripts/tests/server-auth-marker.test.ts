import assert from "node:assert/strict";

import {
  SERVER_AUTH_MARKER_ID,
  parseServerAuthIdentity,
  serializeServerAuthIdentity,
  type ServerAuthIdentity,
} from "../../src/lib/auth/server-auth-marker";

const ID = "3f6c1c2e-0a4b-4c1d-9e2f-7a8b9c0d1e2f";

/**
 * Parse a marker the test expects to be well-formed.
 *
 * The assertion narrows the type instead of a cast: parseServerAuthIdentity returns null for anything
 * it cannot trust, so every field read below has to happen on a value that is known not to be null.
 */
function parseOk(json: string): ServerAuthIdentity {
  const parsed = parseServerAuthIdentity(json);
  assert.notEqual(parsed, null, `expected this marker to parse: ${json}`);
  if (parsed === null) throw new Error("unreachable: asserted above");
  return parsed;
}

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

// A marker with an id is usable, and an unstated role is not an admin.
assert.equal(parseOk(JSON.stringify({ id: ID })).isAdmin, false);

// A blank email is no email, not an empty string.
assert.equal(parseOk(JSON.stringify({ id: ID, email: "  " })).email, null);

// Only a boolean true grants admin; the string "true" is not a role.
assert.equal(parseOk(JSON.stringify({ id: ID, isAdmin: "true" })).isAdmin, false);
