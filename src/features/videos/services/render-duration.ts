/**
 * Resolve the render duration without truncating the audio track.
 *
 * Standard automated vertical videos remain limited to 60 seconds. Bounded
 * long-form ceilings are available only to server-authorized Layl and Hady programmes.
 * The 0.8s tail preserves the end of speech and the audio fade.
 */
export const MAX_AUTO_VIDEO_SECONDS = 60;

/**
 * A story carries a whole arc, so it gets its own ceiling. Al-Qasas alone runs from the river to the
 * sea, and cutting it to fit the short-format cap drops the verse people remember. Vertical video
 * runs to three minutes as a Short, so 90 seconds is not a format problem. Quran and adhkar keep 60.
 */
export const STORY_AUTO_VIDEO_SECONDS = 90;

/**
 * The quran films are allowed 90 seconds, and the number is not taste.
 *
 * The same film is published to YouTube Shorts and to Facebook Reels, and Reels stop at 90
 * seconds. A longer quran film would be a Short on one surface and not a Reel on the other,
 * which means either a broken Reel or two edits of every film. 90 keeps one film working
 * everywhere the two-slot cadence publishes it.
 *
 * It exists because the recitation is chapter-level: the bundled CC0 set has 21 chapters at
 * or under 90 seconds, and only 12 of them fit the 60-second ceiling. This is what turns the
 * quran runway from two and a half days into a week.
 */
export const QURAN_MAX_VIDEO_SECONDS = 90;

/**
 * The ceiling for an auto-generated film, and it is a parameter rather than a constant in the
 * render, because it is a measurement and not a law.
 *
 * On 2026-12-17, across twenty factory films: films of 25 seconds or less had a median of 28.5
 * views, films longer than 25 seconds a median of 3.0. In that day's own batch the three films
 * were indistinguishable on every template measure and differed in length alone - 30, 41 and 49
 * seconds against 345, 120 and 72 views, in that order. So the number that moves views is the
 * one nobody had parameterised.
 *
 * This is NOT the quran ceiling. QURAN_MAX_VIDEO_SECONDS is 90 because a chapter has to stay
 * whole enough to be recognised as that chapter, and it is a different number for a different
 * reason; the two must not be collapsed into one.
 *
 * The cap refuses rather than truncates: resolveRenderDuration throws when the narration does
 * not fit, with the numbers in the message. A film cut short mid-ayah would be worse than a film
 * that failed at build where somebody can see it.
 */
export const AUTO_FILM_MAX_SECONDS_DEFAULT = 30;

/**
 * The ceiling the render reads, from AUTO_VIDEO_MAX_SECONDS so it can move without a deploy of
 * the constant. Anything outside 10-60 falls back to the default rather than being trusted: a
 * typo in an environment variable must not become a two-minute film or a zero-second one.
 */
export function autoFilmMaxSeconds(raw: string | number | null | undefined = process.env.AUTO_VIDEO_MAX_SECONDS): number {
  const value = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  if (!Number.isFinite(value) || value < 10 || value > MAX_AUTO_VIDEO_SECONDS) return AUTO_FILM_MAX_SECONDS_DEFAULT;
  return value;
}

export function resolveRenderDuration(
  audioDuration: number,
  targetVideoSeconds: number = 18,
  maxDurationSeconds: number = MAX_AUTO_VIDEO_SECONDS,
): number {
  // Only the dedicated, server-authorized programmes may opt into long-form durations.
  // A ceiling below the standard one is honoured as given: that is how the auto films are held to
  // AUTO_FILM_MAX_SECONDS without a second duration function. Anything at or above it keeps the
  // 60-second standard, and the two programme ceilings stay explicit because they are authorizations
  // rather than preferences.
  const maxAllowed = maxDurationSeconds === 135 ? 135
    : maxDurationSeconds === 120 ? 120
    : maxDurationSeconds === QURAN_MAX_VIDEO_SECONDS ? QURAN_MAX_VIDEO_SECONDS
    : Math.min(MAX_AUTO_VIDEO_SECONDS, Math.max(10, Number.isFinite(maxDurationSeconds) ? maxDurationSeconds : MAX_AUTO_VIDEO_SECONDS));
  const target = Number.isFinite(targetVideoSeconds)
    ? Math.min(45, Math.max(10, targetVideoSeconds))
    : 18;

  if (!Number.isFinite(audioDuration) || audioDuration <= 0) {
    return target;
  }

  const desired = Math.max(Math.min(target, 10), audioDuration + 0.8);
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

export function resolveRenderVideoBitrateCap(durationSeconds: number, vertical: boolean): number {
  const qualityCeiling = vertical ? 8_000_000 : 10_000_000;
  const safeDuration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 1;
  const sizeCeiling = Math.floor((RENDER_SIZE_CEILING_BYTES * 8) / safeDuration);
  return Math.max(1_200_000, Math.min(qualityCeiling, sizeCeiling));
}
