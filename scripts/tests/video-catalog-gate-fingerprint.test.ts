import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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

// The list of sources is hand-picked, and that is the defect this covers: on 2026-12-26 the digest
// reader was fixed to consult both tags a master's name can carry, the fingerprint did not move, and
// two finished films kept the verdict written by the reader that had just been replaced. A check whose
// inputs are chosen by hand goes on certifying a verdict a later fix has already made wrong, so the
// digest module is asserted to be an input here, and a change to a rule inside it is asserted to move
// the fingerprint.
assert.ok(
  generator.SOURCES.includes("src/features/videos/services/master-file-digest.ts"),
  "the digest module decides whether the published file is the file the approval describes, so it must be one of the fingerprint's inputs",
);

const sources = generator.SOURCES.map((path: string) => ({ path, text: readFileSync(path, "utf8") }));
const digestModule = "src/features/videos/services/master-file-digest.ts";
const withChangedDigestRule = sources.map((source: { path: string; text: string }) =>
  source.path === digestModule
    ? { ...source, text: source.text.replace("const ARCHIVE_TAG =", "const ARCHIVE_TAG_RENAMED =") }
    : source,
);
assert.notEqual(
  withChangedDigestRule.find((source: { path: string }) => source.path === digestModule)?.text,
  sources.find((source: { path: string }) => source.path === digestModule)?.text,
  "the digest module must contain the rule this test changes, or the assertion below proves nothing",
);
assert.notEqual(
  generator.fingerprintOf(withChangedDigestRule),
  generator.fingerprintOf(sources),
  "a rule change inside the digest module must move the fingerprint, so the verdicts it wrote are re-judged",
);

console.log("video-catalog-gate-fingerprint: ok (derived from the rules, and the committed value matches them)");
