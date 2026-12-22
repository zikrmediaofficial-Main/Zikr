/**
 * Who decides that a finished film may publish.
 *
 * It used to be a person. A request was written with `approvalStatus: "awaiting_automated_review"`, the render
 * set it to `awaiting_human_review`, an admin screen listed those rows, and the publisher refused anything that
 * was not `approved`. Films sat in that queue and never published, and the queue was the only thing that could
 * release them.
 *
 * The owner's instruction is that nothing may wait for him. So the decision moves to `evaluateAutoApproval`,
 * which is a pure function over measurements: every verse matches the mushaf, the recording is in the rights
 * register, the copy survives every platform's cut, and the picture is long enough, bright enough and moving
 * enough. This module is the adapter between a finished render and that function, and it is where the two
 * conventions meet: a measurement that was never taken refuses exactly like a measurement that failed, because
 * "we did not look" is not evidence that a film is safe to publish.
 *
 * The switch `VIDEO_AUTO_APPROVAL` is off by default. Off, this module changes nothing and the old behaviour
 * stands. On, the predicate is the writer of `approvalStatus`, and the human queue is no longer a waiting room:
 * a row that lands there is decided by the same function, approved or failed with the gate that refused it.
 */
import {
  evaluateAutoApproval,
  type AutoApprovalCopyRepair,
  type AutoApprovalDecision,
  type AutoApprovalInput,
} from "./video-auto-approval";
import { APPROVED_RECITATION_SOURCES } from "@/features/videos/data/approved-sources.generated";
import { audioProvenanceFromRecord, type FilmAudioProvenance } from "@/features/media/services/video-audio-source";
import { renderLengthClass, type RenderLengthClass } from "./legacy-render-envelope";
import { attestVideoApprovalChecks, attestationsComplete, describeMissingAttestations } from "./automated-approval-attestation";
import { createAutomatedVideoQaApproval, type VideoApprovalSnapshot } from "./video-publish-approval";
import type { VideoMediaFacts } from "./video-frame-diversity";

const OFF_VALUES = new Set(["0", "false", "off", "no", "disabled"]);

/** Whether the predicate, rather than a person, decides that a film may publish. */
/**
 * The register's source id for whatever the row declared, resolving a host through audio_hosts.
 *
 * Two spellings reach this function and only one of them is a source id: content.audioSourceId is the
 * id, and content.reciterSource is a host the register may record for an entry. The alias path in
 * assertApprovedAudioSource covers the older ids; this covers the hosts.
 */
export function resolveDeclaredAudioSourceId(content: Record<string, unknown>): unknown {
  const declared = typeof content.audioSourceId === "string" && content.audioSourceId.trim()
    ? content.audioSourceId.trim()
    : null;
  if (declared) return declared;
  const reciterSource = typeof content.reciterSource === "string" ? content.reciterSource.trim().toLowerCase() : "";
  if (!reciterSource) return undefined;
  const byId = APPROVED_RECITATION_SOURCES.find((candidate) => candidate.id === reciterSource);
  if (byId) return byId.id;
  const byAlias = APPROVED_RECITATION_SOURCES.find((candidate) =>
    ((candidate as { aliases?: readonly string[] }).aliases ?? []).includes(reciterSource));
  if (byAlias) return byAlias.id;
  const byHost = APPROVED_RECITATION_SOURCES.find((candidate) =>
    ((candidate as { audioHosts?: readonly string[] }).audioHosts ?? [])
      .some((host) => reciterSource === String(host).toLowerCase()));
  if (byHost) return byHost.id;
  // Unresolved: return the host unchanged so the refusal names what the row actually said.
  return content.reciterSource;
}

export function videoAutoApprovalEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = env.VIDEO_AUTO_APPROVAL;
  if (raw === undefined) return false;
  return !OFF_VALUES.has(raw.trim().toLowerCase());
}

/**
 * Each platform's own ceiling for the caption it accepts, plus our own ceiling for the first line.
 *
 * These are the platforms' published limits, not a number recalled from memory: the "560-character cut" that
 * appeared in an earlier brief could not be found anywhere in the tree, and a gate against a figure nobody can
 * point at is not a gate.
 */
export const AUTO_APPROVAL_PLATFORM_LIMITS: readonly { platform: string; limit: number }[] = [
  { platform: "youtube", limit: 5000 },
  { platform: "instagram", limit: 2200 },
  { platform: "tiktok", limit: 2200 },
  { platform: "facebook", limit: 63206 },
];

/** A film's facts as the render left them. A null measurement was not taken. */
export type RenderFacts = {
  verses: AutoApprovalInput["verses"];
  audio: { sourceId: unknown; urls: readonly unknown[]; provenance?: FilmAudioProvenance | null };
  copy: { title: string; description: string; credit: string };
  media: {
    seconds: number | null;
    firstFrameLuma: number | null;
    motionShare: number | null;
    /** The kind of film the row declares itself to be; absent is unknown, measured as a short. */
    lengthClass?: RenderLengthClass;
    /** The row's category; quran films are measured against their own window. */
    category?: string;
    /** A span cut out of a chapter, held to the recitation floor; a whole chapter is not. */
    quranSpan?: boolean;
  };
  platforms?: readonly { platform: string; limit: number }[];
};

const NOT_MEASURED = "not measured at render completion";

/**
 * The decision for one finished film.
 *
 * A measurement that is null is replaced by a value that cannot pass its own gate, so the refusal names the
 * gate and says it was not measured rather than inventing a number. That keeps the one rule the predicate was
 * built around: not measured refuses exactly like mismatch.
 */
export function decideFromRender(facts: RenderFacts): AutoApprovalDecision {
  const { seconds, firstFrameLuma, motionShare } = facts.media;
  const media = {
    seconds: seconds ?? -1,
    firstFrameLuma: firstFrameLuma ?? -1,
    motionShare: motionShare ?? -1,
    lengthClass: facts.media.lengthClass ?? ("unknown" as RenderLengthClass),
    category: facts.media.category,
    quranSpan: facts.media.quranSpan,
  };
  const decision = evaluateAutoApproval({
    verses: facts.verses,
    audio: facts.audio,
    copy: { ...facts.copy, platforms: facts.platforms ?? AUTO_APPROVAL_PLATFORM_LIMITS },
    media,
  });
  if (decision.approved) return decision;
  // Say which of the four media numbers was never taken, so the report is actionable rather than "media".
  if (decision.gate === "media") {
    const missing = [
      seconds === null ? "duration" : null,
      firstFrameLuma === null ? "first frame luminance" : null,
      motionShare === null ? "motion share" : null,
    ].filter(Boolean);
    if (missing.length) {
      return {
        ...decision,
        reason: `media: ${missing.join(", ")} ${NOT_MEASURED}`,
      };
    }
  }
  return decision;
}

/**
 * A finished request's facts, as the render left them.
 *
 * The verse check is the one the card gate writes; when a request carries none, the state is `not_measured`
 * rather than a hopeful `match`, because a category that never had its verses compared to the mushaf has not
 * earned the gate. Whatever writes it must compare the RENDERED card - the card's own text field - and not the
 * request's text: a gate that compares the request to the row it was copied from passes a film whose card shows
 * no verse at all, which is the failure it exists to stop. The picture measurements come from the technical QA snapshot when the harness wrote them and
 * are null when it did not, so the refusal can name the number that was never taken.
 *
 * The film's length comes from the QA snapshot's own `media.durationSeconds`, which is the duration the file
 * reports about itself. It used to come from `renderDurationMs`, and that was not the film's length at all: it is
 * the wall clock of the render, so a 35.3s film was measured as 113.8s and refused for being 113.8s long. A row
 * that carries no reported duration is passed through as null and refused as unmeasured, because falling back to
 * the render's wall clock would put a number back where a measurement belongs.
 */
export function factsFromRenderContent(input: {
  title: string;
  description: string;
  content: Record<string, unknown>;
  /** The render's wall clock, kept because callers report it. Never read as the film's length. */
  renderDurationMs: number;
  /** The row's template version, one of the two things `renderLengthClass` reads the class from. */
  templateVersion?: string | null;
  /** The row's category, which decides which duration envelope the media gate applies. */
  category?: string | null;
}): RenderFacts {
  const content = input.content;
  // Whether the row is a span or a whole chapter is read from the row itself, not from the category: a
  // window writes quranWindow and the two cut points, a chapter writes neither. The quran floor depends on
  // that difference, so it is measured here rather than assumed from "quran".
  const quranSpan =
    (content.quranWindow !== null && typeof content.quranWindow === "object") ||
    typeof content.audioStartMs === "number" ||
    typeof content.audioEndMs === "number";
  const verseCheck = content.autoApprovalVerseCheck && typeof content.autoApprovalVerseCheck === "object"
    ? (content.autoApprovalVerseCheck as Record<string, unknown>)
    : {};
  const state = verseCheck.state === "match" || verseCheck.state === "mismatch" ? verseCheck.state : "not_measured";
  const qa = content.videoTechnicalQa && typeof content.videoTechnicalQa === "object"
    ? (content.videoTechnicalQa as Record<string, unknown>)
    : {};
  const measurements = qa.measurements && typeof qa.measurements === "object"
    ? (qa.measurements as Record<string, unknown>)
    : qa;
  const qaMedia = qa.media && typeof qa.media === "object" ? (qa.media as Record<string, unknown>) : {};
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const reportedSeconds = number(qaMedia.durationSeconds);
  const seconds = reportedSeconds !== null && reportedSeconds > 0 ? Number(reportedSeconds.toFixed(3)) : null;
  return {
    verses: {
      state,
      detail:
        typeof verseCheck.detail === "string" && verseCheck.detail.trim()
          ? verseCheck.detail
          : "no verse check is recorded on this request",
    },
    audio: {
      // A source id, never a host. reciterSource is typed as a host - verses.quran.com,
      // mirrors.quranicaudio.com, wikimedia-commons-bundled - and passing it here refused a CDN row as
      // "not in the rights register" for naming a host, on 2026-12-20. A row that carries only a host
      // is resolved to the entry that records that host, and a host no entry records stays unresolved
      // so the check refuses it by name rather than by accident.
      sourceId: resolveDeclaredAudioSourceId(content),
      urls: [content.audioUrl],
      // What the voice step (or the recitation fetch) wrote onto content.audio when it produced the audio.
      // Reading it here is the difference between "this film has no licence on the recording it plays" and
      // "this film plays no recording": on 2026-12-20 the gate could not tell the two apart and refused
      // three TTS films for not naming a recitation source they do not have.
      provenance: audioProvenanceFromRecord(content.audio),
    },
    copy: {
      title: input.title,
      description: input.description,
      credit: typeof content.sourceLabel === "string" ? content.sourceLabel : "",
    },
    media: {
      seconds,
      firstFrameLuma: number(measurements.firstFrameLuma),
      motionShare: number(measurements.motionShare),
      lengthClass: renderLengthClass({ template_version: input.templateVersion ?? null, content }),
      ...(input.category ? { category: input.category } : {}),
      ...(quranSpan ? { quranSpan: true } : {}),
    },
  };
}

/**
 * What to write onto the request for a decision.
 *
 * Approved, the film carries the record the predicate produced and the id of the engine that approved it, so
 * "approved" always has an author and a measurement behind it. Refused, it carries the gate and the reason and
 * leaves the approval fields empty - the film fails, it does not wait.
 */
export function autoApprovalContentPatch(decision: AutoApprovalDecision, reviewedAt: string): Record<string, unknown> {
  if (decision.approved) {
    return {
      approvalStatus: "approved",
      approvalReviewerId: "system:zikr-video-factory",
      approvalReviewedAt: reviewedAt,
      autoApproval: decision.record,
    };
  }
  return {
    approvalStatus: "qa_failed",
    approvalReviewerId: null,
    approvalReviewedAt: null,
    autoApproval: decision.record,
    autoApprovalRefusal: { gate: decision.gate, reason: decision.reason },
  };
}

/**
 * The patch for an approved film that the publish gate will actually accept.
 *
 * `autoApprovalContentPatch` writes `approvalStatus: "approved"` and the predicate's record, and the
 * publish gate then refuses the row anyway, because it reads `content.qualityReview` and the approval
 * digest, and the predicate never wrote either. That is the gap that held row 346b9e99 at its 18:00Z
 * slot on 2026-12-22 with `video_not_approved`: approved by one rule, refused by the other, and no
 * path between them.
 *
 * So the approval is written in the shape the gate reads: the five checks, each from the source that
 * can attest it, folded into `createAutomatedVideoQaApproval` with the digest of the file being
 * published. Null when any check has no attestation - the row then keeps its current status and the
 * caller records which checks are missing, because a film nobody could attest must not be approved by
 * default and must not sit silently either.
 */
export function autoApprovalAttestedPatch(input: {
  decision: AutoApprovalDecision;
  reviewedAt: string;
  snapshot: VideoApprovalSnapshot;
  media?: VideoMediaFacts | null;
  captions?: { rendered?: boolean | null; verifiedAt?: string | null } | null;
}): { patch: Record<string, unknown> | null; missing: string[]; attestations: ReturnType<typeof attestVideoApprovalChecks>["attestations"] } {
  const attestation = attestVideoApprovalChecks({ decision: input.decision, media: input.media ?? null, captions: input.captions ?? null });
  if (!attestationsComplete(attestation.checks)) {
    return { patch: null, missing: attestation.missing, attestations: attestation.attestations };
  }
  const approval = createAutomatedVideoQaApproval({
    snapshot: input.snapshot,
    checks: attestation.checks,
    reviewedAt: input.reviewedAt,
  });
  if (!approval) {
    // The digest could not be built - a missing source or content hash, an unknown audience - so the
    // approval cannot describe the file. Refusing here is the same rule as an unattested check.
    return {
      patch: null,
      missing: ["the approval digest could not be built from this row's source, content and file"],
      attestations: attestation.attestations,
    };
  }
  return {
    patch: {
      ...autoApprovalContentPatch(input.decision, input.reviewedAt),
      ...approval,
      autoApprovalAttestations: attestation.attestations,
    },
    missing: [],
    attestations: attestation.attestations,
  };
}

/**
 * The description with the copy gate's repair applied: the first line replaced, everything after it untouched.
 *
 * The gate decides; this is how the repair reaches the row. A repaired caption that stays only in the record
 * would be a decision nobody published, and the publisher reads the description column.
 */
export function applyCopyRepair(
  description: string,
  repair: AutoApprovalCopyRepair | null | undefined,
): string | null {
  if (!repair) return null;
  const lines = (description ?? "").split("\n");
  lines[0] = repair.value;
  return lines.join("\n");
}

/**
 * Whether a request's current approval state is one the predicate decides.
 *
 * The human queue's states are the ones it decides: `awaiting_human_review` and `awaiting_automated_review` are
 * two names for "nobody has decided yet". A film already `approved` or already `qa_failed` is not re-decided
 * here, because re-deciding a published film is how a replacement gets made by accident.
 */
export function isUndecidedApprovalStatus(value: unknown): boolean {
  return value === "awaiting_human_review" || value === "awaiting_automated_review";
}
