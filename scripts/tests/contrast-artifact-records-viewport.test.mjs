import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * A sweep that reports "clean" without recording the width it measured leaves the reader unable to
 * say what the clean number is about. The deploy runs the admin sweep at one width; a second
 * invocation at another width is being added. Two artifacts that differ only in their numbers, with
 * nothing saying which viewport produced which, are indistinguishable once they are in a run's
 * artifacts - and the first person to compare them will compare 390 against 1280 and draw a
 * conclusion about a regression.
 *
 * So the artifact carries its viewport. This test holds that.
 */

const sweep = readFileSync(fileURLToPath(new URL("../contrast-sweep.mjs", import.meta.url)), "utf8");

// The width is a real option with a real default, not a constant buried in the file.
assert.match(sweep, /const WIDTH = Number\(arg\("width", "390"\)\)/, "the sweep must take its width from --width");

// The artifact payload must carry it, next to the numbers it qualifies.
const writeIndex = sweep.indexOf("writeFileSync(JSON_OUT");
assert.ok(writeIndex > 0, "the sweep must write an artifact");
const payload = sweep.slice(writeIndex, writeIndex + 900);
assert.match(payload, /viewport:\s*\{\s*width:\s*WIDTH/, "the artifact must record the width it measured at");
assert.match(payload, /sliceHeight:\s*SLICE/, "the artifact must record the slice height too, or a reader cannot tell how the page was cut up");

// A page entry that carries numbers must not be able to claim a viewport of its own: one artifact,
// one viewport. If per-page viewports are ever added, this test should be rewritten deliberately.
assert.ok(!/perPage\.push\(\{[^}]*viewport/.test(sweep), "per-page viewports would let one artifact describe two measurements");

console.log("contrast-artifact-records-viewport: ok");
