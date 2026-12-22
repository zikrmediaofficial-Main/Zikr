/**
 * Resolve the render duration without truncating the audio track.
 *
 * The ceilings themselves live in `duration-ceilings.ts`, one table, one row per class of film, and
 * they are re-exported here so every existing import keeps working. They were declared in this file
 * until 2026-12-22, which is how `STORY_AUTO_VIDEO_SECONDS = 90` came to be a number no render ever
 * used: the whitelist below held 135, 120 and the quran ceiling, so a request for 90 was clamped to
 * the short-format cap and the declared ceiling never reached a film. Reading the whitelist from the
 * table is what stops that repeating.
 *
 * The 0.8s tail preserves the end of speech and the audio fade.
 */
import { allowedRenderEnvelopeSeconds } from "./duration-ceilings";

export {
  AUTO_FILM_MAX_SECONDS_DEFAULT,
  MAX_AUTO_VIDEO_SECONDS,
  QURAN_MAX_VIDEO_SECONDS,
  STORY_AUTO_VIDEO_SECONDS,
  autoFilmMaxSeconds,
} from "./duration-ceilings";

import { MAX_AUTO_VIDEO_SECONDS, autoFilmMaxSeconds } from "./duration-ceilings";


/**
 * The speed the narration is read at, measured rather than assumed: 11 characters a second is the
 * arithmetic the factory's own budget uses, and it is the same number the renderer's audio lands on.
 */
export const NARRATION_CHARS_PER_SECOND = 11;

/** How many seconds of audio a script of this length will need, by the measured rate. */
export function estimatedNarrationSeconds(text: string): number {
  return Math.max(0, (text ?? "").trim().length) / NARRATION_CHARS_PER_SECOND;
}

/** The longest script that still fits the ceiling, in characters. */
export function narrationCharacterBudget(ceilingSeconds: number = autoFilmMaxSeconds()): number {
  // The renderer adds 0.8s of tail to the audio before comparing, so the budget is the ceiling
  // minus that tail, at the measured rate.
  return Math.floor(Math.max(0, ceilingSeconds - 0.8) * NARRATION_CHARS_PER_SECOND);
}

/**
 * Refuse at enqueue what the renderer would refuse at build.
 *
 * On 2026-12-20 six requests failed at render with "the narration is longer than the automated
 * video limit", five of them written by hand: the writer accepted a script needing 44 seconds of
 * audio and the refusal arrived hours later, in a row nobody reads. The ceiling is right - it is a
 * measurement, 25 seconds or less earned a median 28.5 views against 3.0 above it - so the defect
 * is that it is enforced in the wrong place.
 *
 * This calls resolveRenderDuration with the estimate, so the message a person reads in the form is
 * the message the render would have given, and the two cannot drift: there is one comparison.
 */
export function assertNarrationFitsAutoCeiling(
  text: string,
  options: { ceilingSeconds?: number; targetSeconds?: number } = {},
): void {
  const ceiling = options.ceilingSeconds ?? autoFilmMaxSeconds();
  // It throws, with the operator's Arabic message naming both numbers, when the narration does not fit.
  resolveRenderDuration(estimatedNarrationSeconds(text), options.targetSeconds ?? 18, ceiling);
}

export function resolveRenderDuration(
  audioDuration: number,
  targetVideoSeconds: number = 18,
  maxDurationSeconds: number = MAX_AUTO_VIDEO_SECONDS,
  /**
   * A floor the FILM must reach, not the audio. A quran film may not be under a minute, and Al-Fatiha's
   * recitation is 58.8 seconds - so the last frame is held and the audio track is padded with silence for
   * the difference. That is a render parameter: the recitation itself is untouched, nothing is slowed, and
   * the alternative was an exception recorded on the first surah of the mushaf.
   */
  floorSeconds: number = 0,
): number {
  // Only the envelopes in the duration table may be asked for. That set used to be written here as
  // 135, 120 and the quran ceiling, which is why a story film asking for its own declared 90 was
  // clamped to the short-format cap and the layl programme's raised 180 was clamped to 120: the
  // whitelist, not the constants, was deciding film length. A ceiling below the standard one is still
  // honoured as given, which is how the auto films are held to AUTO_FILM_MAX_SECONDS without a second
  // duration function.
  const envelopes = allowedRenderEnvelopeSeconds();
  const maxAllowed = envelopes.includes(maxDurationSeconds)
    ? maxDurationSeconds
    : Math.min(MAX_AUTO_VIDEO_SECONDS, Math.max(10, Number.isFinite(maxDurationSeconds) ? maxDurationSeconds : MAX_AUTO_VIDEO_SECONDS));
  const target = Number.isFinite(targetVideoSeconds)
    ? Math.min(45, Math.max(10, targetVideoSeconds))
    : 18;

  if (!Number.isFinite(audioDuration) || audioDuration <= 0) {
    return target;
  }

  const floor = Number.isFinite(floorSeconds) && floorSeconds > 0 ? floorSeconds : 0;
  const desired = Math.max(Math.min(target, 10), audioDuration + 0.8, floor);
  if (desired > maxAllowed) {
    // This message is what the operator reads in the saved-videos list when a render
    // is refused, so it is Arabic and it names both numbers instead of a code.
    throw new Error(
      "التعليق أطول من حد الفيديو الآلي: الصوت يحتاج " +
        desired.toFixed(1) +
        " ثانية مع نهايته، والحد الأقصى " +
        maxAllowed.toFixed(1) +
        " ثانية. اختصر التعليق ثم أعد التوليد؛ لا يُقص الصوت تلقائيًا.",
    );
  }

  return Math.min(maxAllowed, desired);
}

/**
 * Every generated video is stored under the project's 50 MiB per-object ceiling,
 * so the encoder is given a bitrate budget instead of a fixed quality ceiling.
 * The budget keeps 2 MiB of headroom for the container, audio and faststart
 * relocation, and it only lowers the rate: short clips keep the full ceiling.
 */
export const RENDER_SIZE_CEILING_BYTES = 48 * 1024 * 1024;

/** What the audio track spends of that budget. It is part of the file, so it is part of the sum. */
export const RENDER_AUDIO_BITRATE_BPS = 128_000;

/**
 * How much a real encoder can overshoot its nominal rate on a hard scene. The budget is a target, not a
 * promise, and the check that matters happens after the file exists.
 */
const ENCODER_OVERSHOOT_HEADROOM = 0.92;

export function resolveRenderVideoBitrateCap(durationSeconds: number, vertical: boolean): number {
  const qualityCeiling = vertical ? 8_000_000 : 10_000_000;
  const safeDuration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 1;
  const totalBudget = (RENDER_SIZE_CEILING_BYTES * 8) / safeDuration;
  // The audio was missing from this sum, which is why a 285.9-second film encoded at the "ceiling"
  // arrived at 54,318,200 bytes against a 50 MiB object limit: the budget described the video track and
  // the file is the video plus the audio. The floor of 1.2 Mbps did the rest - on a long film it
  // overrode the derived budget entirely, so the number the encoder was given could not fit the object
  // no matter what the arithmetic said.
  const videoBudget = Math.floor((totalBudget - RENDER_AUDIO_BITRATE_BPS) * ENCODER_OVERSHOOT_HEADROOM);
  return Math.max(400_000, Math.min(qualityCeiling, videoBudget));
}
