/**
 * The band a render asserts against is the band it records, and a QA that cannot run says so.
 *
 * Two Badr films were rejected on 2026-12-18 with «this render recorded no caption band to assert
 * against». They were fine: the render passed ownCaptionBand to the QA and then wrote `captionBand ??
 * null` into the request - null for every film that is not Layl - so the revalidation of the same file
 * had nothing to assert against and called that a rejection.
 *
 * The distinction this file holds: a missing artefact is a pipeline gap with its own name, and a band in
 * the wrong place is a content failure. They are not the same finding and must not read the same.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

// The recorded band is the one the QA used.
assert.ok(
  worker.includes("captionBand: ownCaptionBand,"),
  "the render must record the band its QA asserted against, not the Layl-only composition band",
);
assert.ok(
  !/captionBand:\s*captionBand\s*\?\?\s*null/u.test(worker),
  "recording null for every non-Layl film is what made the revalidation reject its own render",
);

// Absent is not wrong.
assert.ok(
  worker.includes('reject(\n        "caption-band-missing"') || worker.includes('"caption-band-missing"'),
  "a missing band must be reported under its own label rather than as a caption-band rejection",
);
assert.ok(
  worker.includes("That is a pipeline gap rather than a content failure"),
  "and the message must say which kind of failure it is",
);

// A film the factory did not draw cannot be screened for the geometry it drew.
assert.ok(
  worker.includes("const isFactoryRender = (content: Record<string, unknown> | null): boolean =>"),
  "the revalidation must be able to tell a factory render from a produced film",
);
assert.ok(
  worker.includes("the factory did not render this film (no render record)"),
  "and say so once per row rather than rejecting it forever",
);

console.log("caption band: recorded as asserted, absent named as a pipeline gap, and produced films left alone");
