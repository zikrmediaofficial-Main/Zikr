/**
 * A VAPID bundle has to say when it was made, and when it changed.
 *
 * On 2026-12-19 a subscription created on 21 November had every push refused with HTTP 403. A key
 * rotation explains that exactly - a subscription is bound to the public key it was created with -
 * and it could not be ruled out, because the bundle recorded only `keys` and `publicKey`. There was
 * no creation time and no rotation time, so "the key changed on a date" was unprovable.
 *
 * The database writes the bundle once, so a rotation is not possible through today's code. This
 * pins the rule anyway: the moment a replacement path exists, an unexplained 403 must not come back.
 */
import assert from "node:assert/strict";

import { stampVapidBundle } from "../../supabase/functions/prayer-notification-worker/vapid-bundle.ts";

const NOW = "2026-12-19T12:00:00.000Z";
const EARLIER = "2026-11-21T14:04:00.000Z";

// A first write is stamped with its creation time, and is not a rotation.
const first = stampVapidBundle(null, { publicKey: "pk-a", keys: { privateKey: "x" } }, NOW);
assert.equal(first.createdAt, NOW, "a new bundle records when it was made");
assert.equal(first.rotatedAt, undefined, "a first write is not a rotation");

// The same key coming back is the stored bundle, unchanged: no new creation time, no rotation.
const same = stampVapidBundle(
  { publicKey: "pk-a", keys: { privateKey: "x" }, createdAt: EARLIER },
  { publicKey: "pk-a", keys: { privateKey: "x" } },
  NOW,
);
assert.equal(same.createdAt, EARLIER, "the same key keeps its original creation time");
assert.equal(same.rotatedAt, undefined, "the same key is not a rotation");

// A different key is a rotation: the lineage's creation time is kept and the change is dated.
const rotated = stampVapidBundle(
  { publicKey: "pk-a", keys: { privateKey: "x" }, createdAt: EARLIER },
  { publicKey: "pk-b", keys: { privateKey: "y" } },
  NOW,
);
assert.equal(rotated.createdAt, EARLIER, "a rotation keeps when the lineage started");
assert.equal(rotated.rotatedAt, NOW, "a rotation records when the key changed");
assert.equal(rotated.publicKey, "pk-b", "the stored bundle is the new key, not the old one");

// A bundle written before timestamps existed has no creation time to inherit, so the rotation
// dates itself and says nothing false about the past.
const rotatedFromUndated = stampVapidBundle(
  { publicKey: "pk-a", keys: { privateKey: "x" } },
  { publicKey: "pk-b", keys: { privateKey: "y" } },
  NOW,
);
assert.equal(rotatedFromUndated.createdAt, NOW, "an undated lineage starts its record at the rotation");
assert.equal(rotatedFromUndated.rotatedAt, NOW, "and the rotation is still dated");

console.log("vapid-bundle-timestamps: creation and rotation are both dated, and the same key is not a rotation");
