/**
 * Whether a film may go out without a person looking at it.
 *
 * The owner's instruction is that approval is his and no film waits for him, so a film that generated
 * successfully is approved and scheduled to its slot by itself. The whole safety of that rests on what
 * "successfully generated" means, and it cannot mean "the render finished": today a film rendered, the
 * publisher reported success, and nothing published, which is the same false green in the other direction.
 * It means the gates passed, and each gate is a refusal rather than a warning, because a warning in an
 * unattended run at 04:30 is a film on the channel.
 *
 * Four gates, and every one records what it measured beside the threshold it measured against - not only
 * the failing ones. A record that says "verses ok" and nothing about what was compared cannot be
 * re-examined when the mushaf source or the motion floor changes, and re-examining it is the point of
 * keeping it.
 *
 * This function is pure: it takes measurements and returns a decision. The caller does the effects - the
 * record, the scheduled_at, the queue row - because approval and enqueue have to be one step, or a film is
 * placed and never published.
 */
import {
  TTS_NARRATION_SOURCE_ID,
  assertFilmAudioRights,
  type FilmAudioProvenance,
} from "../../media/services/video-audio-source";
import { type RenderLengthClass } from "./legacy-render-envelope";
import { MEDIA_MAX_LONG_FORM_SECONDS } from "./video-frame-diversity";

export type AutoApprovalGateId = "verses" | "audioRights" | "copy" | "media";

export type AutoApprovalGate = {
  id: AutoApprovalGateId;
  ok: boolean;
  /** What was measured, in words a person can check: "3 of 3 verses matched". */
  measured: string;
  /** What it was measured against: "every verse matches the mushaf". */
  threshold: string;
};

export type AutoApprovalRecord = {
  engine: "zikr_video_factory";
  version: string;
  gates: readonly AutoApprovalGate[];
};

export type AutoApprovalDecision =
  | { approved: true; record: AutoApprovalRecord }
  | { approved: false; gate: AutoApprovalGateId; record: AutoApprovalRecord; reason: string };

export const AUTO_APPROVAL_VERSION = "2026-12-21-auto-approval-v2";
/**
 * The ceiling the factory films at, and the floor under it.
 *
 * These are a measurement, not an instruction. On 17 December a views reading across twenty factory films put
 * length first: films of 25 seconds or less had a median of 28.5 views, films longer than 25 a median of 3.0,
 * and that day's own batch differed in length alone - 30, 41 and 49 seconds against 345, 120 and 72 views.
 * The window below is that evidence turned into a threshold (commit 666ea3af, PR #938).
 *
 * It said "the owner's numbers, not mine" until 21 December, and nothing supported that: no message, no
 * instruction, and a search of the memory vault returned nothing. A comment that manufactures his authority
 * for a number he never gave is how a measurement becomes a briefing, so it now says what it is.
 */
export const AUTO_FILM_MIN_SECONDS = 25;
export const AUTO_FILM_MAX_SECONDS = 30;
/** A frame this dark is a poster frame a viewer swipes past; the shipped card films measured 3.8. */
export const AUTO_FILM_MIN_FIRST_FRAME_LUMA = 12;
/** Below this share of moving frames a film measures as a still. */
export const AUTO_FILM_MIN_MOTION_SHARE = 0.5;
/** The first line has to survive a collapsed description on a phone. */
export const AUTO_FILM_MAX_FIRST_LINE = 100;

export type AutoApprovalInput = {
  verses: { state: "match" | "mismatch" | "not_measured"; detail: string };
  audio: {
    sourceId: unknown;
    urls: readonly unknown[];
    /**
     * What the producing step wrote about the audio it made. Absent means nobody recorded it, and that is a
     * refusal: the gate cannot tell a narration it owns from a recording it has no licence for.
     */
    provenance?: FilmAudioProvenance | null;
  };
  copy: {
    title: string;
    description: string;
    credit: string;
    /** Each platform's own ceiling for the caption it will accept. */
    platforms: readonly { platform: string; limit: number }[];
  };
  /**
   * `lengthClass` is the row's own declaration of what kind of film it is, read by `renderLengthClass`
   * and never guessed from the duration: absent is `unknown`, and unknown is measured against the
   * stricter envelope.
   */
  media: {
    seconds: number;
    firstFrameLuma: number;
    motionShare: number;
    lengthClass?: RenderLengthClass;
  };
};

function verseGate(verses: AutoApprovalInput["verses"]): AutoApprovalGate {
  return {
    id: "verses",
    ok: verses.state === "match",
    measured: verses.state === "not_measured" ? `not measured: ${verses.detail}` : `${verses.state}: ${verses.detail}`,
    threshold: "every verse matches the mushaf; an unmeasured verse counts as a refusal",
  };
}

function audioGate(audio: AutoApprovalInput["audio"]): AutoApprovalGate {
  const verdict = assertFilmAudioRights(audio);
  return {
    id: "audioRights",
    ok: verdict.ok,
    measured: verdict.ok
      ? verdict.sourceId === TTS_NARRATION_SOURCE_ID
        ? "the film's audio is narration our voice step produced, so there is no recording to license"
        : `source ${verdict.sourceId} in the register, every URL on its host`
      : verdict.reason,
    threshold:
      "a film that plays a recording names a source in the rights register and plays only on that source's hosts; " +
      "a film whose audio our voice step produced passes; a film that records neither is refused",
  };
}

function copyGate(copy: AutoApprovalInput["copy"]): AutoApprovalGate {
  const firstLine = copy.description.split("\n")[0]?.trim() ?? "";
  const problems: string[] = [];
  if (!copy.title.trim()) problems.push("no title");
  if (!copy.description.trim()) problems.push("no description");
  if (!copy.credit.trim()) problems.push("no credit line");
  if (firstLine.length > AUTO_FILM_MAX_FIRST_LINE) problems.push(`first line ${firstLine.length} characters`);
  const longest = Math.max(copy.description.length, copy.title.length + copy.description.length);
  for (const platform of copy.platforms) {
    if (longest > platform.limit) problems.push(`${platform.platform} cuts at ${platform.limit}`);
  }
  return {
    id: "copy",
    ok: problems.length === 0,
    measured:
      problems.length === 0
        ? `title ${copy.title.length} and description ${copy.description.length} characters, credit present, first line ${firstLine.length}`
        : problems.join(", "),
    threshold:
      `title, description and credit present; first line at most ${AUTO_FILM_MAX_FIRST_LINE} characters; ` +
      "the description inside every platform's own cut",
  };
}

/**
 * The duration envelope for the kind of film this is.
 *
 * The 25-30s window is the shorts envelope, and applying it to a long-form episode fails the film for
 * being the kind of film it is. On 2026-12-20 three long-form films of 113.8s, 118.0s and 156.5s were
 * refused by it, which reads as a quality judgement and is not one. A long-form film is measured against
 * the long-form ceiling the technical QA already applies to every render, and the gate says plainly that
 * the shorts window does not apply to it. The picture measurements below still apply to both: a poster
 * frame and a still film are defects in either class.
 */
function durationEnvelope(lengthClass: RenderLengthClass): { min: number; max: number; words: string } {
  if (lengthClass === "long") {
    return {
      min: 0,
      max: MEDIA_MAX_LONG_FORM_SECONDS,
      words: `long-form film: at most ${MEDIA_MAX_LONG_FORM_SECONDS}s (the ${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}s shorts envelope does not apply)`,
    };
  }
  return {
    min: AUTO_FILM_MIN_SECONDS,
    max: AUTO_FILM_MAX_SECONDS,
    words:
      `${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}s` +
      (lengthClass === "unknown" ? " (the row declares no length class, so the shorts envelope applies)" : ""),
  };
}

function mediaGate(media: AutoApprovalInput["media"]): AutoApprovalGate {
  const lengthClass: RenderLengthClass = media.lengthClass ?? "unknown";
  const envelope = durationEnvelope(lengthClass);
  const problems: string[] = [];
  if (!(media.seconds >= envelope.min && media.seconds <= envelope.max)) {
    problems.push(
      lengthClass === "long"
        ? `${media.seconds.toFixed(1)}s long, over the ${MEDIA_MAX_LONG_FORM_SECONDS}s long-form ceiling`
        : `${media.seconds.toFixed(1)}s long`,
    );
  }
  if (!(media.firstFrameLuma >= AUTO_FILM_MIN_FIRST_FRAME_LUMA)) {
    problems.push(`first frame luminance ${media.firstFrameLuma.toFixed(1)}`);
  }
  if (!(media.motionShare >= AUTO_FILM_MIN_MOTION_SHARE)) {
    problems.push(`${(media.motionShare * 100).toFixed(0)}% of frames move`);
  }
  return {
    id: "media",
    ok: problems.length === 0,
    measured:
      problems.length === 0
        ? `${media.seconds.toFixed(1)}s${lengthClass === "long" ? " (long-form)" : ""}, first frame ${media.firstFrameLuma.toFixed(1)}, ${(media.motionShare * 100).toFixed(0)}% of frames move`
        : problems.join(", "),
    threshold:
      `${envelope.words}, first frame at least ${AUTO_FILM_MIN_FIRST_FRAME_LUMA} ` +
      `luminance, at least ${(AUTO_FILM_MIN_MOTION_SHARE * 100).toFixed(0)}% of frames moving`,
  };
}

export function evaluateAutoApproval(input: AutoApprovalInput): AutoApprovalDecision {
  const gates = [verseGate(input.verses), audioGate(input.audio), copyGate(input.copy), mediaGate(input.media)];
  const record: AutoApprovalRecord = { engine: "zikr_video_factory", version: AUTO_APPROVAL_VERSION, gates };
  const failed = gates.find((gate) => !gate.ok);
  if (!failed) return { approved: true, record };
  return { approved: false, gate: failed.id, record, reason: `${failed.id}: ${failed.measured}` };
}
