import assert from "node:assert/strict";

import { VIDEO_CATALOG_GATE_FINGERPRINT } from "../../src/features/social/services/video-catalog-gate-fingerprint.generated";

// The fingerprint is what makes a blocked verdict stale when the gate's rules change, so it has to be
// derived from those rules rather than from a date someone remembers to bump. This recomputes it from
// the gate's own source: a rule change that forgets to regenerate fails here, which is the whole point.
// @ts-expect-error - the generator is a plain .mjs script with no declaration file
const generator = await import("../../scripts/ci/generate-video-catalog-gate-fingerprint.mjs");

const recomputed = generator.fingerprintOf(generator.readSources());
assert.equal(
  recomputed,
  VIDEO_CATALOG_GATE_FINGERPRINT,
  "the committed gate fingerprint does not match the gate's source: run pnpm video:catalog-gate:fingerprint",
);
assert.match(VIDEO_CATALOG_GATE_FINGERPRINT, /^[0-9a-f]{16}$/, "the fingerprint is a 16-character hex digest");

console.log("video-catalog-gate-fingerprint: ok (derived from the rules, and the committed value matches them)");
