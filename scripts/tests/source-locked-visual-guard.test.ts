import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// A Quran render came back with giant garbled Latin letters behind the verse on
// 2026-12-02 (request 99fce204): the clip library had no match, the router fell
// through to a generative provider, and nothing refused the result.
const job = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

assert.match(job, /const sourceLockedVisualCategory =\n\s+\["quran", "hadith", "dua", "adhkar", "story"\]\.includes\(String\(request\.category\)\) &&\n\s+!generativeVisualProgram;/);
// User 47225231: provider visuals are wanted for Layl, Hadi, the clay prophet
// stories and the promo videos, and only those four. The exemption must be built
// from those markers alone, so Quran, hadith, dua, adhkar and plain story content
// keep the ban.
assert.match(job, /const generativeVisualProgram =\n\s+isLaylProgram \|\|\n\s+isHadyProgram \|\|\n\s+isProphetStoryRequest \|\|\n\s+request\.content\?\.workflow === "promo-campaign";/);
assert.ok(
  job.indexOf("const generativeVisualProgram =") < job.indexOf("const sourceLockedVisualCategory ="),
  "the program exemption must be computed before the source-locked ban uses it",
);
assert.match(job, /aiResult\.ok && sourceLockedVisualCategory && aiResult\.provider !== "clip_library"/);
assert.match(job, /aiFallbackReason: "generated-visual-blocked-for-source-locked-content"/);
assert.match(job, /if \(sourceLockedVisualCategory && aiVideoPath && request\.content\?\.aiProvider !== "clip_library"\)/);
assert.match(job, /Source-locked religious content cannot render a generated provider visual/);

const checkAt = job.indexOf("Source-locked religious content cannot render a generated provider visual");
// The branch wrapped the background in a sequence case: `backgroundSequence ? renderSequenceBackground(...)
// : aiVideoPath || (...)`. The draw now starts at the sequence expression, and main's provider-video
// expression is still the non-sequence branch, which is asserted below so wrapping it cannot drop it.
// The draw now starts one step earlier: `const backgroundRender = backgroundSequence ? renderSequenceBackground(...)`.
// The anchor follows the code, and the invariant it protects is unchanged - the guard is above whatever
// expression first draws a frame.
const backgroundAt = job.indexOf("const backgroundRender = backgroundSequence");
assert.ok(
  job.includes(": aiVideoPath || ("),
  "main's provider-video background is still the case a sequence does not replace",
);
assert.ok(checkAt > 0 && backgroundAt > checkAt, "the visual guard must run before the background is drawn");

// The publication gate reads the template pin and the visual asset list at the top
// level of content. A finished render must therefore write the asset it actually
// drew there, and list every storyboard scene asset, or the gate reviews a stale pin
// (quran 99fce204: pinned midnight-skyline, drew manuscript-library, blocked).
assert.match(job, /\{ templateAssetKey: renderAssetBinding\.templateAssetKey \}/);
assert.match(job, /visualAssetKeys: \[\.\.\.new Set\(storyboard\.scenes\.map\(\(scene\) => scene\.assetKey\)\)\]/);
const bindingAt = job.indexOf("{ templateAssetKey: renderAssetBinding.templateAssetKey }");
const renderAt = job.indexOf("      render: {", bindingAt);
assert.ok(bindingAt > 0 && renderAt > bindingAt, "the asset binding must be written outside the render block, where the gate reads it");

console.log("source-locked-visual-guard: ok");
