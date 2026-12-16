import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

const start = worker.indexOf("export async function revalidateLegacyRendersWithP08(");
assert.ok(start >= 0, "the worker must expose the pre-gate revalidation pass");
const end = worker.indexOf("export async function processTemplateVideoQueue(");
assert.ok(end > start, "the pass must be defined next to the queue processor");
const block = worker.slice(start, end);

assert.ok(
  block.includes("content->videoTechnicalQa=is.null"),
  "only rows with no verified P08 snapshot may be measured",
);
assert.ok(
  block.includes("createVideoTechnicalQaSnapshot(filePath, row.id, temp, undefined, {"),
  "the stored file must be measured with the same P08 gate as a fresh render",
);
// The gate a stored film is measured with must be the one the render was screened with. It used to
// take the defaults, which are the third-party-footage screen with no caption band, so our own
// captions were read as burned-in lettering and every captioned film failed its own gate.
// Which screen applies comes from whose footage it is, decided once in renderProvenance, and the
// positive caption assertion for our own art is what keeps the screen meaningful on our output.
// The invariant is that the screen is decided by whose footage it is, not by this pass choosing for
// itself. Two shapes satisfy it today: resolving the provenance here, or asking the shared resolver
// that also consults a clip's stored text-screen verdict. Pinning either call by name is how this
// assertion broke when the second shape was introduced, so it accepts both and names the property.
assert.ok(
  block.includes("textScreenForRender(row)") ||
    (block.includes("renderProvenance(row)") && block.includes("textScreenFor(provenance)")),
  "the stored film is screened by the provenance rule rather than by this pass deciding again",
);
assert.ok(
  block.includes('excludedTextBands: textScreen === "provider-negative" ? recordedBands : undefined'),
  "third-party footage keeps the negative screen, and our own art is not screened negatively",
);
assert.ok(
  block.includes("captionBand: recordedBands?.[0]"),
  "our own film must declare the band its captions were asserted against",
);
assert.ok(
  block.includes("maxDurationSeconds: isLongFormRender(row) ? MEDIA_MAX_LONG_FORM_SECONDS : MEDIA_MAX_DURATION_SECONDS"),
  "only a long-form film is measured against the long-form duration limit",
);
// A pass must say which screen and envelope measured the film, or a reader cannot tell a new pass
// from an old one on the deploy that introduced them.
assert.ok(
  block.includes('": screen=" + textScreen') &&
    block.includes('" envelope=" + String(snapshot.envelope?.maxDurationSeconds ?? MEDIA_MAX_DURATION_SECONDS)') &&
    block.includes('" captionBand="'),
  "a revalidation pass must log the screen, the envelope and the caption band it measured with",
);
assert.ok(
  block.includes("&status=eq.completed&updated_at=eq."),
  "the snapshot write must be guarded by the row version it measured",
);
assert.ok(
  block.includes("social_publish_queue?content_id=eq."),
  "a render that already reached a platform must never be rendered again",
);
assert.ok(block.includes('status: "pending"'), "a genuinely rejected unpublished render is queued again");
assert.ok(!block.includes('status: "failed"'), "the pass must never bury a render in a terminal failure");

const call = worker.indexOf("await revalidateLegacyRendersWithP08(3)");
assert.ok(call > end, "the queue processor must run the pass");
const callBlock = worker.slice(Math.max(0, call - 500), call + 500);
assert.ok(callBlock.includes("catch (error)"), "a revalidation failure must never stop the render queue");

console.log("P08 pre-gate revalidation contract passed.");
