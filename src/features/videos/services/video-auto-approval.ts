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
import { assertApprovedAudioSource } from "../../media/services/video-audio-source";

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

export const AUTO_APPROVAL_VERSION = "2026-12-17-auto-approval-v1";
/** The ceiling the factory films at, and the floor under it. Both are the owner's numbers, not mine. */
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
     * What the render used as this film's audio, from the audio policy: `arabic_tts` for a narration,
     * `quran_ayah_cdn` or `human_recording` for a recitation, `source_audio` for anything else.
     *
     * It decides whether the rights register applies at all. Optional so an older caller keeps its
     * behaviour: absent is not "narration", it is "not stated", and that still faces the register.
     */
    sourceKind?: unknown;
  };
  copy: {
    title: string;
    description: string;
    credit: string;
    /** Each platform's own ceiling for the caption it will accept. */
    platforms: readonly { platform: string; limit: number }[];
  };
  media: { seconds: number; firstFrameLuma: number; motionShare: number };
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
  // A narration is not a recitation, so the register does not govern it.
  //
  // The render path learned this first: it computes `playsRecitation` and only then asks the register, after
  // the first version of that check refused a Friday dua for audio it does not use. The approval path never
  // got the same test, so on 2026-12-20 it refused three TTS-narrated films for "naming no recitation source"
  // - audio that is not a recitation, on surahs the bundled set does not contain. A guard added in one place
  // and not the other is a guard that half works, and the half that failed was deciding whether a film lives.
  //
  // Deliberately narrow: only `arabic_tts` skips. `source_audio` and an unstated kind still face the
  // register, because a film whose audio we cannot name is the case the register exists for.
  const sourceKind = typeof audio.sourceKind === "string" ? audio.sourceKind.trim() : "";
  if (sourceKind === "arabic_tts") {
    return {
      id: "audioRights",
      ok: true,
      measured: "no recitation audio: the render used Arabic TTS narration, so the rights register does not apply",
      threshold: "the recitation source is in the rights register and every audio URL is on that source's own host",
    };
  }
  const verdict = assertApprovedAudioSource(audio);
  return {
    id: "audioRights",
    ok: verdict.ok,
    measured: verdict.ok ? `source ${verdict.sourceId} in the register, every URL on its host` : verdict.reason,
    threshold: "the recitation source is in the rights register and every audio URL is on that source's own host",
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

function mediaGate(media: AutoApprovalInput["media"]): AutoApprovalGate {
  const problems: string[] = [];
  if (!(media.seconds >= AUTO_FILM_MIN_SECONDS && media.seconds <= AUTO_FILM_MAX_SECONDS)) {
    problems.push(`${media.seconds.toFixed(1)}s long`);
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
        ? `${media.seconds.toFixed(1)}s, first frame ${media.firstFrameLuma.toFixed(1)}, ${(media.motionShare * 100).toFixed(0)}% of frames move`
        : problems.join(", "),
    threshold:
      `${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}s, first frame at least ${AUTO_FILM_MIN_FIRST_FRAME_LUMA} ` +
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
