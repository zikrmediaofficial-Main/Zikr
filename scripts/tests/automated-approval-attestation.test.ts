import assert from "node:assert/strict";
import { attestVideoApprovalChecks, attestationsComplete, describeMissingAttestations } from "../../src/features/videos/services/automated-approval-attestation";
import { autoApprovalAttestedPatch } from "../../src/features/videos/services/video-auto-approval-wiring";
import type { AutoApprovalDecision } from "../../src/features/videos/services/video-auto-approval";
import type { VideoMediaFacts } from "../../src/features/videos/services/video-frame-diversity";
import type { VideoApprovalSnapshot } from "../../src/features/videos/services/video-publish-approval";

// On 2026-12-22 row 346b9e99 was passed over at its 18:00Z slot with "video_not_approved - no publish
// approval for this row's file". The file was fine, the recording was in the rights register, and the
// auto-approval predicate had a rule for the text, the rights and the picture. What it never wrote was
// `content.qualityReview`, which is the field the publish gate reads. Approved by one rule, refused by
// the other.
//
// These assertions are that gap closed: five checks, each from a named source, and a film is approved
// only when every one of them was attested. The last assertions are the ones that matter most - a check
// nobody could attest stays false, and a replaced render earns a new digest rather than inheriting one.

const gates = (overrides: Partial<Record<"verses" | "audioRights" | "copy" | "media", boolean>> = {}) => [
  { id: "verses" as const, ok: overrides.verses ?? true, measured: "3 of 3 verses matched", threshold: "every verse matches the mushaf" },
  { id: "audioRights" as const, ok: overrides.audioRights ?? true, measured: "recitation source in the register", threshold: "the recording is licensed" },
  { id: "copy" as const, ok: overrides.copy ?? true, measured: "title and description inside every platform limit", threshold: "the copy survives every platform's cut" },
  { id: "media" as const, ok: overrides.media ?? true, measured: "35.3s, first frame 42 luma, motion share 0.31", threshold: "long enough, bright enough, moving enough" },
];

const approved = (overrides: Parameters<typeof gates>[0] = {}): AutoApprovalDecision => ({
  approved: true,
  record: { engine: "zikr_video_factory", version: "test", gates: gates(overrides) },
});

const healthyAudio: VideoMediaFacts = {
  videoCodec: "h264",
  audioCodec: "aac",
  width: 1080,
  height: 1920,
  frameRate: 30,
  durationSeconds: 35.3,
  sizeBytes: 4_000_000,
  audioMeanVolumeDb: -18.2,
  audioPeakVolumeDb: -1.4,
  containerFormat: "mp4",
};

const snapshot: VideoApprovalSnapshot = {
  category: "quran",
  sourceHash: "a".repeat(64),
  contentHash: "b".repeat(64),
  templateVersion: "v3",
  videoUrl: "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/film.mp4",
  audience: "general",
};

// Every check attested: the five flags are true, and the patch carries the shape the publish gate reads.
const complete = attestVideoApprovalChecks({ decision: approved(), media: healthyAudio, captions: { rendered: true, verifiedAt: "2026-12-22T16:00:00Z" } });
assert.equal(attestationsComplete(complete.checks), true, "five attested checks are a complete checklist");
assert.deepEqual(complete.missing, []);
assert.equal(complete.checks.sourceVerified, true, "sourceVerified comes from the verses gate");
assert.equal(complete.checks.rightsReviewed, true, "rightsReviewed comes from the rights register");
assert.equal(complete.checks.visualsReviewed, true, "visualsReviewed comes from the media gate");
assert.equal(complete.checks.audioReviewed, true, "audioReviewed comes from the file's own audio track");
assert.equal(complete.checks.captionsReviewed, true, "captionsReviewed comes from the caption probe");
assert.match(complete.attestations.find((entry) => entry.check === "audioReviewed")!.detail, /aac, mean -18\.2 dB, peak -1\.4 dB/);

const patch = autoApprovalAttestedPatch({ decision: approved(), reviewedAt: "2026-12-22T20:00:00Z", snapshot, media: healthyAudio, captions: { rendered: true, verifiedAt: "2026-12-22T16:00:00Z" } });
assert.ok(patch.patch, "a fully attested film gets a patch");
assert.equal(patch.patch!.approvalStatus, "approved");
const qualityReview = patch.patch!.qualityReview as Record<string, unknown>;
for (const check of ["sourceVerified", "audioReviewed", "visualsReviewed", "captionsReviewed", "rightsReviewed"]) {
  assert.equal(qualityReview[check], true, "qualityReview carries " + check + " because the publish gate reads it");
}
assert.equal(qualityReview.mode, "automated");
assert.equal(typeof patch.patch!.approvalSnapshotHash, "string", "the approval is bound to a file digest");
assert.equal((patch.patch!.approvalSnapshotHash as string).length, 64);

// THE HONEST REFUSAL. No caption evidence: the film is not approved, and the row names the check.
const noCaptions = autoApprovalAttestedPatch({ decision: approved(), reviewedAt: "2026-12-22T20:00:00Z", snapshot, media: healthyAudio, captions: null });
assert.equal(noCaptions.patch, null, "a check nobody attested does not default to true");
assert.match(noCaptions.missing.join(" "), /captionsReviewed/);
assert.match(describeMissingAttestations(noCaptions.missing), /not approved: .*captionsReviewed/);

// A silent track is not a reviewed track, and the refusal says which number failed.
const silent = attestVideoApprovalChecks({ decision: approved(), media: { ...healthyAudio, audioMeanVolumeDb: -60 }, captions: { rendered: true, verifiedAt: "x" } });
assert.equal(silent.checks.audioReviewed, false);
assert.match(silent.missing.join(" "), /silence/);

// A clipping track is refused for the other end of the band.
const clipping = attestVideoApprovalChecks({ decision: approved(), media: { ...healthyAudio, audioPeakVolumeDb: 0 }, captions: { rendered: true, verifiedAt: "x" } });
assert.equal(clipping.checks.audioReviewed, false);
assert.match(clipping.missing.join(" "), /clipping/);

// A failed gate refuses its check even when the file is perfect.
const failedVerses = attestVideoApprovalChecks({ decision: approved({ verses: false }), media: healthyAudio, captions: { rendered: true, verifiedAt: "x" } });
assert.equal(failedVerses.checks.sourceVerified, false);
assert.equal(attestationsComplete(failedVerses.checks), false);

// No media facts at all: unmeasured is refused exactly like failed.
const noFacts = attestVideoApprovalChecks({ decision: approved(), media: null, captions: { rendered: true, verifiedAt: "x" } });
assert.equal(noFacts.checks.audioReviewed, false);
assert.match(noFacts.missing.join(" "), /never measured/);

// THE RE-RENDER CASE, which is what stalled the row. The same film at a new URL is a different file,
// so the approval digest changes with it - the new render earns its own approval rather than inheriting
// the old one, and nobody has to press anything for that to happen.
const firstRender = autoApprovalAttestedPatch({ decision: approved(), reviewedAt: "2026-12-22T20:00:00Z", snapshot, media: healthyAudio, captions: { rendered: true, verifiedAt: "x" } });
const secondRender = autoApprovalAttestedPatch({ decision: approved(), reviewedAt: "2026-12-22T20:00:00Z", snapshot: { ...snapshot, videoUrl: snapshot.videoUrl!.replace("film.mp4", "film-v2.mp4") }, media: healthyAudio, captions: { rendered: true, verifiedAt: "x" } });
assert.notEqual(firstRender.patch!.approvalSnapshotHash, secondRender.patch!.approvalSnapshotHash, "a replaced render gets its own digest, not the previous approval");

console.log("automated approval: five checks, each from a source that can attest it");
