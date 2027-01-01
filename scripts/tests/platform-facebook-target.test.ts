import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { platformPlayback, readFacebookTarget } from "../../src/features/videos/services/platform-playback";

// A row's metadata is untyped JSON. The Facebook player builds a URL out of what it finds there, so the
// value has to be narrowed where it is read - a cast at the call site is how something that is not an id
// ends up in a URL, and it is what the typechecker caught on the platform-player branch.

assert.deepEqual(
  readFacebookTarget({ facebookId: " 1234567890_9876543210 " }),
  { id: "1234567890_9876543210", kind: null },
  "an id is trimmed and a missing kind is null",
);
assert.deepEqual(
  readFacebookTarget({ facebookPublishedId: "111_222", facebookId: "333" }),
  { id: "111_222", kind: null },
  "the published id wins over the legacy key",
);
assert.deepEqual(
  readFacebookTarget({ facebookId: "111_222", facebookPublishedIdKind: "post" }),
  { id: "111_222", kind: "post" },
  "a kind the player understands is kept",
);
assert.deepEqual(
  readFacebookTarget({ facebookId: "111_222", facebookPublishedIdKind: "story" }),
  { id: "111_222", kind: null },
  "a kind it does not understand is dropped rather than passed on",
);
for (const bad of [42, true, {}, [], null, undefined, "   "]) {
  assert.deepEqual(readFacebookTarget({ facebookId: bad }), { id: null, kind: null }, `not an id: ${String(bad)}`);
}
assert.deepEqual(readFacebookTarget(null), { id: null, kind: null }, "no metadata is no target");

// The narrowed id is what the player receives, and it still builds the same URL.
const target = readFacebookTarget({ facebookId: "1234567890_9876543210" });
const playback = platformPlayback(null, target.id);
assert.equal(playback?.platform, "facebook");
assert.equal(playback?.watchUrl, "https://www.facebook.com/1234567890/videos/9876543210");

// ---- and the page passes the narrowed value, never the raw metadata -----------------------------------
const page = readFileSync("src/app/(ar)/videos/[slug]/page.tsx", "utf8");
assert.match(page, /const facebookTarget = readFacebookTarget\(video\.metadata\)/, "the page narrows once");
assert.match(page, /platformPlayback\(video\.youtubeId, facebookTarget\.id/, "and passes the narrowed id");
assert.equal(
  /platformPlayback\(\s*video\.youtubeId,\s*video\.metadata\?\.facebook/.test(page),
  false,
  "raw metadata never reaches the player",
);

console.log("platform-facebook-target: ok (the id and kind are narrowed where they are read)");
