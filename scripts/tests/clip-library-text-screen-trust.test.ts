import assert from "node:assert/strict";
import {
  clipIdFromContent,
  textScreenForClip,
} from "../../src/features/videos/services/clip-library-text-screen-trust";

// A clip that has been screened and cleared must not be re-screened on every render; an unscreened
// or flagged clip must keep the full negative screen. The trust cannot become a blanket skip, so
// every case that is not an explicit clean verdict fails closed.

const CLIP = "f904c194-0000-4000-8000-000000000001";

// 1. The id a request recorded, read only from the rights snapshot and only when it is a UUID.
assert.equal(clipIdFromContent({ clipLibraryRights: { clipId: CLIP } }), CLIP);
assert.equal(clipIdFromContent({ clipLibraryRights: { clipId: "not-a-uuid" } }), null);
assert.equal(clipIdFromContent({ clipLibraryRights: {} }), null);
assert.equal(clipIdFromContent({}), null);
assert.equal(clipIdFromContent(null), null);

// 2. Our own art keeps the positive caption check whatever the verdict says.
assert.equal(textScreenForClip({ provenance: "own", clipVerdict: null }), "own-caption-positive");
assert.equal(textScreenForClip({ provenance: "own", clipVerdict: "flagged" }), "own-caption-positive");

// 3. Third-party footage: only an explicit clean verdict skips the negative screen.
assert.equal(textScreenForClip({ provenance: "third_party", clipVerdict: "clean" }), "own-caption-positive");
assert.equal(textScreenForClip({ provenance: "third_party", clipVerdict: "flagged" }), "provider-negative");
assert.equal(textScreenForClip({ provenance: "third_party", clipVerdict: null }), "provider-negative");

console.log("clip-library-text-screen-trust: ok");
