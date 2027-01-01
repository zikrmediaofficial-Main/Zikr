import assert from "node:assert/strict";

import {
  VERIFIED_EMAIL_HEADER,
  VERIFIED_USER_HEADER,
  applyVerifiedUser,
  readVerifiedUser,
} from "../../src/lib/auth/verified-user-header";

const ID = "3f6c1c2e-0a4b-4c1d-9e2f-7a8b9c0d1e2f";

// A forged inbound pair never survives: with no verified user the proxy clears both.
const forged = new Headers({ [VERIFIED_USER_HEADER]: ID, [VERIFIED_EMAIL_HEADER]: "attacker@example.com" });
applyVerifiedUser(forged, null);
assert.equal(forged.get(VERIFIED_USER_HEADER), null, "an inbound user header must be cleared when nothing was verified");
assert.equal(forged.get(VERIFIED_EMAIL_HEADER), null);

// The same forged pair is replaced, not merged, when the proxy did verify someone.
const replaced = new Headers({ [VERIFIED_USER_HEADER]: "00000000-0000-0000-0000-000000000000", [VERIFIED_EMAIL_HEADER]: "attacker@example.com" });
applyVerifiedUser(replaced, { id: ID, email: "admin@zikrmediaofficial.dpdns.org" });
assert.equal(replaced.get(VERIFIED_USER_HEADER), ID);
assert.equal(replaced.get(VERIFIED_EMAIL_HEADER), "admin@zikrmediaofficial.dpdns.org");

// A value that is not a user id is not forwarded even when the caller believes it verified someone.
const junk = new Headers();
applyVerifiedUser(junk, { id: "not-a-uuid" });
assert.equal(junk.get(VERIFIED_USER_HEADER), null);

// The handler trusts a well-formed pair and nothing else.
assert.deepEqual(readVerifiedUser((n) => (n === VERIFIED_USER_HEADER ? ID : null)), { id: ID });
assert.deepEqual(
  readVerifiedUser((n) => (n === VERIFIED_USER_HEADER ? ID : n === VERIFIED_EMAIL_HEADER ? "a@b.co" : null)),
  { id: ID, email: "a@b.co" },
);
assert.equal(readVerifiedUser(() => null), null, "no header means the caller verifies for itself");
assert.equal(readVerifiedUser((n) => (n === VERIFIED_USER_HEADER ? "admin" : null)), null);
assert.equal(readVerifiedUser((n) => (n === VERIFIED_USER_HEADER ? "  " : null)), null);
