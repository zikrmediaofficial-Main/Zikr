/**
 * Who attests each of the five approval checks, and from what.
 *
 * The publish gate refuses a video row unless `content.qualityReview` carries all five checks true
 * (`REQUIRED_VIDEO_APPROVAL_CHECKS`). The factory does write that field - `template-video-automation.ts`
 * calls `createAutomatedVideoQaApproval` with the render's own QA - so a film is approved or refused on
 * measurements the render recorded. The live queue rows of 2026-12-22 show both outcomes: films with all
 * five checks true, and a film refused with a written reason for exceeding the reviewed duration ceiling.
 *
 * Three things a reader of this file needs, because getting them wrong cost three diagnoses in one night:
 * - The writer is `scripts/jobs/template-video-automation.ts`, which calls `createAutomatedVideoQaApproval`.
 * - The five checks are the render's own QA, evaluated per film, not a constant and not a default.
 * - `autoApprovalContentPatch` in `video-auto-approval-wiring.ts` is a second writer behind `VIDEO_AUTO_APPROVAL`,
 *   which is off: it is inert, it is not the writer, and it is not evidence about any live row.
 *
 * What was missing is a way to read that decision across the queue: which check is attested, by what, and
 * what a row would need for the gate to pass. This module is that reading. It measures; it does not
 * decide, and it writes nothing.
 *
 * So each check gets a named source that can attest it, and the flag is the source's verdict rather
 * than a constant. Three of the five are already measured by the auto-approval predicate
 * (`video-auto-approval.ts`): the verses gate compares the film's text to the mushaf, the audioRights
 * gate asks the recitation register, and the media gate measures the picture. The other two are
 * attested here from the file's own facts, and where there is no automated evidence they stay FALSE
 * and are named - a check that nobody can attest is not a check that passed.
 *
 * The digest rule is the reason this can be automatic at all: the approval is bound to the file's
 * sha256 (`buildVideoApprovalSnapshotHash`), so a replaced render produces a new digest, and the next
 * attestation describes the file that will actually be published. That is what stops a re-render
 * needing a person, without letting an old approval vouch for a new file.
 */
import type { AutoApprovalDecision, AutoApprovalGate } from "./video-auto-approval";
import type { VideoMediaFacts } from "./video-frame-diversity";
import {
  REQUIRED_VIDEO_APPROVAL_CHECKS,
  type VideoApprovalCheck,
  type VideoApprovalChecklist,
} from "./video-publish-approval";

/** One check, the source that can attest it, and what that source measured. */
export type ApprovalAttestation = {
  check: VideoApprovalCheck;
  attested: boolean;
  /** The named source. Empty only when nothing in the system can answer for this check. */
  source: string;
  /** What it measured, in words a person can check, or why it could not. */
  detail: string;
};

/**
 * The band a film's audio track has to be in to count as reviewed.
 *
 * These are properties of the file, not of the film's content: a track that is silent, or one that
 * clips, is a defect the render can see. What this does NOT claim is that a person listened - it
 * claims the audio is present, audible and not distorted, which is exactly what the file can say.
 */
export const AUDIO_ATTESTATION_LIMITS = {
  /** Below this mean volume the track is silence with a file around it. */
  minMeanVolumeDb: -45,
  /** At or above this peak the track is clipping. */
  maxPeakVolumeDb: -0.1,
} as const;

function gateOf(decision: AutoApprovalDecision, id: AutoApprovalGate["id"]): AutoApprovalGate | null {
  return decision.record.gates.find((gate) => gate.id === id) ?? null;
}

function fromGate(decision: AutoApprovalDecision, id: AutoApprovalGate["id"], check: VideoApprovalCheck, source: string): ApprovalAttestation {
  const gate = gateOf(decision, id);
  if (!gate) {
    return { check, attested: false, source, detail: "the " + id + " gate did not run on this film" };
  }
  return { check, attested: gate.ok, source, detail: gate.id + ": " + gate.measured };
}

function attestAudio(media: VideoMediaFacts | null): ApprovalAttestation {
  const source = "the file's own audio track (videoTechnicalQa.media)";
  if (!media) {
    return { check: "audioReviewed", attested: false, source, detail: "the render recorded no media facts, so the audio track was never measured" };
  }
  const codec = typeof media.audioCodec === "string" ? media.audioCodec.trim() : "";
  const mean = media.audioMeanVolumeDb;
  const peak = media.audioPeakVolumeDb;
  if (!codec) {
    return { check: "audioReviewed", attested: false, source, detail: "the file reports no audio codec" };
  }
  if (!Number.isFinite(mean) || !Number.isFinite(peak)) {
    return { check: "audioReviewed", attested: false, source, detail: "the file reports no volume measurement (" + codec + ")" };
  }
  const measured = codec + ", mean " + mean.toFixed(1) + " dB, peak " + peak.toFixed(1) + " dB";
  if (mean < AUDIO_ATTESTATION_LIMITS.minMeanVolumeDb) {
    return { check: "audioReviewed", attested: false, source, detail: measured + " - below " + AUDIO_ATTESTATION_LIMITS.minMeanVolumeDb + " dB is silence, not a recording" };
  }
  if (peak >= AUDIO_ATTESTATION_LIMITS.maxPeakVolumeDb) {
    return { check: "audioReviewed", attested: false, source, detail: measured + " - at or above " + AUDIO_ATTESTATION_LIMITS.maxPeakVolumeDb + " dB is clipping" };
  }
  return { check: "audioReviewed", attested: true, source, detail: measured };
}

function attestCaptions(captions: { rendered?: boolean | null; verifiedAt?: string | null } | null | undefined): ApprovalAttestation {
  const source = "the caption render probe";
  if (!captions || captions.rendered !== true || !captions.verifiedAt) {
    // Named, not defaulted. A film whose captions nobody checked is not a film whose captions passed.
    return { check: "captionsReviewed", attested: false, source, detail: "no caption render check is recorded for this film" };
  }
  return { check: "captionsReviewed", attested: true, source, detail: "captions rendered and probed at " + captions.verifiedAt };
}

/**
 * The five attestations for one film.
 *
 * `media` and `captions` are the evidence the render leaves behind; either may be absent, and an
 * absent measurement refuses its check exactly like a failed one. The decision supplies the three
 * gates the predicate already measures.
 */
export function attestVideoApprovalChecks(input: {
  decision: AutoApprovalDecision;
  media?: VideoMediaFacts | null;
  captions?: { rendered?: boolean | null; verifiedAt?: string | null } | null;
}): { checks: VideoApprovalChecklist; attestations: ApprovalAttestation[]; missing: string[] } {
  const attestations: ApprovalAttestation[] = [
    fromGate(input.decision, "verses", "sourceVerified", "the auto-approval verses gate (text against the mushaf)"),
    attestAudio(input.media ?? null),
    fromGate(input.decision, "media", "visualsReviewed", "the auto-approval media gate (length, first-frame luminance, motion)"),
    attestCaptions(input.captions),
    fromGate(input.decision, "audioRights", "rightsReviewed", "the recitation rights register"),
  ];
  const checks = REQUIRED_VIDEO_APPROVAL_CHECKS.reduce((acc, check) => {
    acc[check] = attestations.find((entry) => entry.check === check)?.attested === true;
    return acc;
  }, {} as VideoApprovalChecklist);
  const missing = attestations.filter((entry) => !entry.attested).map((entry) => entry.check + ": " + entry.detail);
  return { checks, attestations, missing };
}

/** True only when every check has a source that attested it. */
export function attestationsComplete(checks: VideoApprovalChecklist): boolean {
  return REQUIRED_VIDEO_APPROVAL_CHECKS.every((check) => checks[check] === true);
}

/** The one-line reason a row is unapproved, naming the checks that are missing rather than the verdict. */
export function describeMissingAttestations(missing: readonly string[]): string {
  if (missing.length === 0) return "";
  return "not approved: " + missing.join("; ");
}
