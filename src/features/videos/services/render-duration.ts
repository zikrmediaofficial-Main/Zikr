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
import { MEASURED_NARRATION_RATE } from "./narration-rate";


/**
 * The speed the narration is read at, from the one table that holds it.
 *
 * It was written here as a literal and repeated as two other literals in two other files - 90 words a
 * minute in the beat sheets, 150 in the Hady show - so the same script was three different lengths
 * depending on which file asked. The number is unchanged; its home is `narration-rate.ts`.
 */
export const NARRATION_CHARS_PER_SECOND = MEASURED_NARRATION_RATE.value;

/**
 * The silence the renderer adds after the narration, in seconds.
 *
 * It preserves the end of speech and the audio fade, and it is part of the film: a 25-second narration
 * makes a 25.8-second film. It was a literal 0.8 in two places in this file until 2027-01-01, when the
 * adhkar window needed the same number to decide whether a dhikr's film would land inside 25-30 before
 * spending an encode. A film's length is its audio plus this, and that sentence is written once.
 */
export const RENDER_AUDIO_TAIL_SECONDS = 0.8;

/** How many seconds of audio a script of this length will need, by the measured rate. */
export function estimatedNarrationSeconds(text: string): number {
  return Math.max(0, (text ?? "").trim().length) / NARRATION_CHARS_PER_SECOND;
}

/** The longest script that still fits the ceiling, in characters. */
export function narrationCharacterBudget(ceilingSeconds: number = autoFilmMaxSeconds()): number {
  // The renderer adds 0.8s of tail to the audio before comparing, so the budget is the ceiling
  // minus that tail, at the measured rate.
  return Math.floor(Math.max(0, ceilingSeconds - RENDER_AUDIO_TAIL_SECONDS) * NARRATION_CHARS_PER_SECOND);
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
 * That measurement set a 30-second window, and the ceiling this function enforces is NOT that 30.
 * `autoFilmMaxSeconds()` returns AUTO_FILM_MAX_SECONDS_DEFAULT, which moved to 60 on 2026-12-20
 * because five prophets episodes carrying 42 to 46 seconds of narration were refused three times
 * each at 30 and landed as failures; duration-ceilings.ts records the move and the reason beside the
 * number. So the sentence above is the history of why a ceiling exists at all, not a statement about
 * which number is in force: read the constant, not this paragraph.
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
  const desired = Math.max(Math.min(target, 10), audioDuration + RENDER_AUDIO_TAIL_SECONDS, floor);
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
 * How much shorter than its own narration a finished film may be before it is a truncated render.
 *
 * Half a second, because the muxer's own rounding and the tail fade are inside it and a real
 * truncation is measured in seconds: the film the renderer makes for an 11.496-second narration is
 * 12.3 seconds (the narration plus the 0.8-second tail), and a film that loses its tail lands at
 * 11.5. A film that lost a scene lands far below its audio, which is the case this catches.
 */
export const RENDER_NARRATION_TOLERANCE_SECONDS = 0.5;

/**
 * Refuse a film that is shorter than the narration it plays.
 *
 * This is the fault the media gate cannot see. The gate measures a film against a length envelope
 * and refuses a 12.3-second film for being under the floor, which is correct and says nothing about
 * WHY the film is 12.3 seconds. On 2026-12-23 two adhkar films were refused that way - 12.3s and
 * 10.0s against a 25-second floor - and the difference between them is the whole point:
 *
 *   - adhkar-morning:19 played 11.496 seconds of narration and came out at 12.3, which is its
 *     narration plus the tail. Nothing was cut. The dhikr was simply short.
 *   - adhkar-evening:19 played 3.072 seconds and came out at 10.0, because the render's own floor
 *     lifted a three-second dhikr to ten. Nothing was cut there either.
 *
 * Both were short scripts, and neither was a truncated render. But a truncated render would have
 * been refused with the same sentence, so the two faults are indistinguishable in the gate's record
 * and the batch went unnoticed for three days. This is the check that separates them, at the render,
 * on the file the renderer just wrote: a film may not be shorter than the audio track it carries.
 *
 * It throws rather than warns, and it throws before the upload, so a truncated render never reaches
 * a row that a publisher can pick up.
 */
export function assertFilmCarriesItsNarration(
  filmSeconds: number,
  audioDurationSeconds: number,
  label: string,
  toleranceSeconds: number = RENDER_NARRATION_TOLERANCE_SECONDS,
): void {
  if (!Number.isFinite(filmSeconds) || filmSeconds <= 0) {
    throw new Error(
      "the render reported no usable duration for " + label + ": ffprobe returned " + String(filmSeconds) + ". " +
        "A film whose length cannot be measured cannot be published.",
    );
  }
  if (!Number.isFinite(audioDurationSeconds) || audioDurationSeconds <= 0) {
    // No narration to compare against: the audio gate refuses a film with no audio of its own, so
    // there is nothing this check can add and it must not invent a refusal of its own.
    return;
  }
  if (filmSeconds + toleranceSeconds < audioDurationSeconds) {
    throw new Error(
      "the render is shorter than its own narration for " + label + ": the film is " +
        filmSeconds.toFixed(2) + "s and its audio track is " + audioDurationSeconds.toFixed(2) + "s, a shortfall of " +
        (audioDurationSeconds - filmSeconds).toFixed(2) + "s. " +
        "That is a truncated render - the muxer, the scene assembly or the encode stopped early - and it is not a " +
        "short script: a short script renders at its narration plus the 0.8s tail. The film is refused before upload.",
    );
  }
}

/**
 * Whether a script is long enough to become a film the media gate will accept.
 *
 * The mirror of `assertNarrationFitsAutoCeiling`, and it exists for the same reason: the gate's
 * floor is a fact about the film that can be known at the writer, so a script that cannot reach it
 * should be refused where somebody is looking rather than rendered, encoded, uploaded and refused
 * hours later as "12.3s long". The estimate is the same measured rate the ceiling uses, so the two
 * halves of the envelope cannot drift apart.
 *
 * The estimate is CONSERVATIVE for this direction, deliberately. Eleven characters a second is the
 * rate the ceiling's arithmetic is built on, and the narration this factory actually produces reads
 * slower than that: the two adhkar films of 23 December measured 11.496s for 98 characters and 3.072s
 * for 30, which is 8.5 and 9.8 characters a second at the voice policy's -10% rate. So a dhikr of
 * about 248 to 275 characters can be skipped here although it would have measured over the floor.
 * That is the trade the owner asked for: a skipped dhikr costs one slot and says why in Arabic, while
 * a rendered dhikr that cannot pass costs an encode, three attempts and a refusal that reads like a
 * render fault. Using the measured rate instead is a separate, smaller change.
 */
export function estimatedNarrationClearsFloor(text: string, floorSeconds: number): boolean {
  return estimatedNarrationSeconds(text) >= Math.max(0, floorSeconds);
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
