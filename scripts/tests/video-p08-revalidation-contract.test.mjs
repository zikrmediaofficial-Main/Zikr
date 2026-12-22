import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// Comments stripped before matching: this file asserts that tokens are present in the worker's source,
// and a comment that names a token satisfies that as well as the code that uses it does. The ratchet in
// source-text-guards-strip-comments.test.mjs holds every guard to this.
const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));

const start = worker.indexOf("export async function revalidateLegacyRendersWithP08(");
assert.ok(start >= 0, "the worker must expose the pre-gate revalidation pass");
const end = worker.indexOf("export async function processTemplateVideoQueue(");
assert.ok(end > start, "the pass must be defined next to the queue processor");
const block = worker.slice(start, end);

// The candidate condition is "no recorded measurement of the file", not "no videoTechnicalQa object". A row
// whose videoTechnicalQa is a refusal record - criterion, measuredAt, p08Refused, no media - carries an object
// and was invisible to this pass, so two queued long-form films with real 285-second files could never be
// measured at all. The same condition has to sit in the write guard: a widened select against an unchanged
// guard finds the row, matches zero rows on the update, and reports "stale", which reads like a pass that
// never ran.
const MEASUREMENT_MISSING = "content->videoTechnicalQa->media->>durationSeconds=is.null";
assert.ok(
  block.includes(MEASUREMENT_MISSING),
  "only rows with no recorded file measurement may be measured",
);
assert.equal(
  block.split(MEASUREMENT_MISSING).length - 1,
  2,
  "the candidate condition and the write guard are the same condition, or the write silently matches nothing",
);
assert.ok(
  !block.includes("&content->videoTechnicalQa=is.null"),
  "the old object-presence filter is gone: a refusal record is an object with no measurement in it",
);
assert.ok(
  block.includes("videoTechnicalQaSuperseded"),
  "a refusal record a measurement replaces is kept, not overwritten: the pass measures, it does not erase evidence",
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
// The band follows the same rule as the screen: name the property, not the spelling. Our own film
// declares the band its captions were asserted against. A produced episode has no composition to
// derive one from, so it asserts none rather than asserting an empty band, which would read as a
// film that had captions and lost them.
assert.ok(
  block.includes("captionBand: recordedBands?.[0]") ||
    /captionBand:\s*factoryRender \? recordedBands\?\.\[0\] : undefined/.test(block),
  "our own film must declare the band its captions were asserted against, and a produced episode must assert none",
);
// Same again for the duration envelope: the requirement is that the limit comes from what the row
// declares, not that it is spelled with one ternary. An undeclared class resolves to the stricter
// envelope inside envelopeForRender, which is why the resolver is accepted here.
assert.ok(
  block.includes("maxDurationSeconds: isLongFormRender(row) ? MEDIA_MAX_LONG_FORM_SECONDS : MEDIA_MAX_DURATION_SECONDS") ||
    (block.includes("envelopeForRender(row)") && block.includes("maxDurationSeconds: envelope.maxDurationSeconds")),
  "only a long-form film is measured against the long-form duration limit, and the envelope comes from what the row declares",
);
// A pass must say which screen and envelope measured the film, or a reader cannot tell a new pass
// from an old one on the deploy that introduced them.
// The requirement is that the line names what measured the film; how the line is assembled around
// those names is not the requirement, and pinning the separators broke this assertion the moment the
// line gained a word about which kind of film it was.
for (const label of ['screen="', 'envelope="', 'captionBand="']) {
  assert.ok(block.includes(label), "a revalidation pass must log the " + label.replace('="', "") + " it measured with");
}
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

const call = worker.indexOf("await revalidateLegacyRendersWithP08(P08_REVALIDATION_MAX_ROWS)");
assert.ok(call > end, "the queue processor must run the pass");
// The cap was ten, which was exactly the backlog on 21 December: a run would have measured nine of ten and
// left the newest - the row due that evening - unmeasured, with nothing in the log to say so. The cap is now a
// named, derived number and the run reports whether it drained the set.
assert.ok(worker.includes("export const P08_REVALIDATION_MAX_ROWS"), "the cap is a named number with a derivation beside it");
assert.ok(block.includes("leftBehind"), "a run must say whether it left rows unmeasured");
assert.ok(block.includes("+ 1"), "one row more than the cap is read, so a drained set is distinguishable from a capped one");
const callBlock = worker.slice(Math.max(0, call - 500), call + 500);
assert.ok(callBlock.includes("catch (error)"), "a revalidation failure must never stop the render queue");

console.log("P08 pre-gate revalidation contract passed.");

// --- a handmade film is not a render, and acceptance holds ---
//
// On 2026-12-20 the pass refused six films placed by hand, put each row back to pending, and the
// render worker spent three attempts on rows that carry no narration at all. Two rules now sit
// beside the one above: a placement row gets its own terminal state instead of the queue, and a
// film its owner has accepted is not screened again.
assert.ok(
  block.includes("if (isPlacementOnlyRequest(row)) {"),
  "the pass must tell a placement row from a render request",
);
const placementGuard = block.indexOf("if (isPlacementOnlyRequest(row)) {");
const requeueAfter = block.indexOf("const requeuedRows = await supabaseServerAdminRequest");
assert.ok(placementGuard > 0 && requeueAfter > placementGuard, "and check it before the requeue");
const placementBranch = block.slice(placementGuard, requeueAfter);
assert.ok(
  placementBranch.includes('status: "needs_replacement"'),
  "a refused placement row records the gap by name",
);
assert.ok(
  placementBranch.includes("error_details: message.slice(0, 2000)"),
  "and carries the criterion that refused it",
);
assert.ok(
  !placementBranch.includes('status: "pending"'),
  "a placement row is never put back in the render queue",
);
assert.ok(
  block.includes("content->ownerAcceptance=is.null"),
  "an accepted film is not screened again, or the acceptance is undone by the next run",
);
assert.ok(
  block.includes("content->p08Refusal=is.null"),
  "and neither is a film that already records its refusal",
);

console.log("P08 placement-row and acceptance contracts passed.");
