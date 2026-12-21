import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
const qaModule = stripComments(readFileSync("src/features/videos/services/video-frame-diversity.ts", "utf8"));
const approval = stripComments(readFileSync("src/features/videos/services/video-publish-approval.ts", "utf8"));
const adminUi = stripComments(readFileSync("src/features/admin/video-requests/components/admin-video-requests-client.tsx", "utf8"));

const qaPosition = worker.indexOf("const videoTechnicalQa = await createVideoTechnicalQaSnapshot(");
const uploadPosition = worker.indexOf("const uploadedMedia = await uploadGeneratedVideoToCloudinary(bytes, storageKey, signal);", qaPosition);
assert.ok(qaPosition >= 0 && uploadPosition > qaPosition, "technical QA must run before every Cloudinary write");
assert.ok(worker.includes("videoTechnicalQaStatus: \"passed\""), "the request must persist the passed P08 state");
assert.ok(worker.includes("const technicalQaPassed = Boolean("), "approval checklist must validate the P08 report");
assert.ok(worker.includes("verifyQaSnapshot(technicalQa)"), "approval must reject tampered or unversioned P08 snapshots");
// The requirement is that the approval revalidates the media facts - and that it measures them against the
// envelope the film was rendered for, because the ordinary 135-second cap made a 285-second film's facts
// «invalid» and reported it as a visual failure. Asserting the one-argument call would forbid the fix.
assert.ok(worker.includes("isVideoMediaFactsValid(technicalQa.media"), "approval must revalidate technical media facts");
assert.ok(worker.includes("mediaDurationLimitFor(technicalQa.envelope)"), "and measure them against the snapshot's own envelope");
// P08 is a hard requirement of the visuals check, and the check now names its conditions so a refusal can
// say which one failed. The requirement is that technicalQaPassed is one of them and that the boolean is
// their conjunction - not that the expression is written as one line.
assert.ok(worker.includes("technicalQaPassed,"), "P08 is a hard requirement for the visuals approval check");
assert.ok(worker.includes("const visualsReviewed = visualFailures.length === 0"), "the visual check is the conjunction of its named conditions");
assert.ok(worker.includes("const visualFailures = Object.entries(visualConditions)"), "and it records which conditions failed");
assert.ok(worker.includes("technicalQaDigest:"), "automated approval must bind the QA digest");
assert.ok(qaModule.includes("containerFormat") && qaModule.includes("facts.audioPeakVolumeDb"), "technical QA must validate container and loudness");
assert.ok(worker.includes("measureFrameDiversity(frames, { mode: \"template\" })"), "the worker must measure sampled frame diversity");
assert.ok(approval.includes("snapshot.technicalQaDigest?.trim()"), "the approval hash must cover the P08 digest");
assert.ok(approval.includes("record(content?.videoTechnicalQa)?.digest"), "the publish queue must recompute its approval hash from the stored P08 digest");
assert.ok(adminUi.includes("function VideoTechnicalQaPanel"), "the reviewer modal must expose a readable P08 report");
assert.ok(adminUi.includes("اجتاز الفحص الآلي") && adminUi.includes("أسباب الرفض"), "the reviewer must see pass/fail state and rejection reasons");
assert.ok(adminUi.includes("إطارات سوداء") && adminUi.includes("تشابه متتالٍ") && adminUi.includes("قمة الصوت"), "the reviewer must see frame and audio metrics");
assert.ok(adminUi.includes("<VideoTechnicalQaPanel content={details.content}"), "the report must appear inside each request's detail modal");
assert.ok(adminUi.includes("parseTechnicalQaRejection(errorText)"), "a rejected render must show its saved P08 rejection report instead of the no-report note");

console.log("P08 worker integration passed: pre-Cloudinary technical checks, sampled frames, verified report and digest-bound approval.");
