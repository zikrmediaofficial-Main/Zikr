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
 * The quran films are allowed 300 seconds, and the number comes from the recitation, not from taste.
 *
 * It was 90 because a Reel stops at 90 seconds and the same film was published to Shorts and to
 * Reels. That is a fact about the destination, and it was being held as a ceiling on the content:
 * every Murattal chapter in the source longer than 90 seconds was unflimable, which is 66 chapters of
 * a licensed, free set. The destination now decides its own surface per film - a film longer than a
 * Reel's ceiling publishes to the Page as an ordinary video instead of being dropped - so this number
 * is free to answer the only question it should: how long may a recitation film be.
 *
 * 300 and not 240, measured across the source's own durations on 2026-12-18. The distribution is
 * cliffs rather than a curve: 21 chapters at or under 90 s, 24 at 120, 31 at 180, 33 at 240, 37 at
 * 300, 46 at 420, 61 at 600. Nothing at all sits between 158 s and 240 s, so a bound in that gap buys
 * nothing, and 300 is the last bound that buys a block of chapters rather than single ones. It also
 * admits Al-Jumu'ah at 285.048 s, which is the chapter the Friday slot asks for by name and has never
 * been able to film.
 *
 * It is also exactly where the P08 QA envelope stops: that envelope accepts at most 300 seconds, so this
 * bound and that envelope meet with no margin at all. A chapter at 299.5 s passes and a chapter at
 * 300.0 s is decided by the envelope rather than by this constant. The next person to move either
 * number should move them together, and the envelope is the one that binds first.
 *
 * This is NOT the auto ceiling. AUTO_FILM_MAX_SECONDS_DEFAULT is the short-format ceiling for auto
 * films, raised from 30 to 60 on 2026-12-20 (see that constant for why),
 * and the Friday hadith ceiling stays where it is: those films are meant to be short, and a ceiling
 * that moves to fit its content is not a ceiling. A recitation film is different content and this is a
 * different number for a different reason.
 */
export const QURAN_MAX_VIDEO_SECONDS = 300;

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
 *
 * It was 30 until 2026-12-20. The 30 came from a twenty-film views sample on 2026-12-17, and it
 * was being read as a ceiling on the content rather than on the sample. Five prophets episodes
 * carrying 42 to 46 seconds of narration were refused three times each on 2026-12-20 and landed
 * as failures. The cap is now 60, which is MAX_AUTO_VIDEO_SECONDS, the standard ceiling the render
 * already had, so the auto cap sits at that ceiling rather than below it, and the clamp in
 * autoFilmMaxSeconds refuses anything longer.
 *
 * The 60 is not his either, and this paragraph said it was until 21 December ("the product owner's
 * answer was that 30 is an old number"). No message from him sets it. It stands on the sample, on the
 * five episodes that failed at 30, and on the project's own standard ceiling - not on his word.
 */
export const AUTO_FILM_MAX_SECONDS_DEFAULT = 60;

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
