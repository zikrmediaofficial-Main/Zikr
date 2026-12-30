/**
 * The duration ceilings, in one table, per class of film.
 *
 * WHY THIS FILE EXISTS
 *
 * On 2026-12-22 a layl row (`346b9e99`, «دقيقتين مع ليل | الحلقة 4») sat past due and unpublished
 * because its own review refused it at 90.51 seconds against a 60-second ceiling. That refusal was
 * one of three numbers in play for the same film: the renderer's envelope, the review's ceiling,
 * and whatever the block message happened to say. They were written in different files as literals,
 * so they could disagree without anyone editing them to disagree.
 *
 * The same day, two of them had already drifted:
 *   - `LAY L_MAX_DURATION_SECONDS` was raised to 180 ("three minutes, not two ... both ceilings move
 *     together or neither does"), and the renderer's envelope stayed at the literal 120.
 *   - `STORY_AUTO_VIDEO_SECONDS` declares 90, and the render's whitelist of allowed ceilings did not
 *     contain 90, so every story film was silently clamped to 60 - the declared ceiling never
 *     reached a render.
 *
 * So the numbers live here, once. Every other module reads this table or the constants derived from
 * it, and `scripts/tests/duration-ceilings.test.ts` fails if a duration ceiling is written as a
 * literal anywhere else.
 *
 * THE RULE
 *
 * A class has one `renderEnvelopeSeconds`: the longest film the renderer will make for it, and the
 * number the render's own whitelist accepts. Its reviewed ceiling is the SAME number by default, so
 * "the review accepts what the renderer is allowed to produce" is a property of this table rather
 * than a comment promising it. A class that deliberately wants the review to accept less than the
 * renderer states `reviewedCeiling` in its row, with the reason in the same row, where the next
 * person to move either number will read it.
 *
 * Adding a class means adding a row. There is no second place to update, and the scan in the test
 * will say so if one appears.
 */
import { LAYL_MAX_DURATION_SECONDS, LAYL_PROGRAM_ID } from "../data/layl-program";
import { HADY_SHOW } from "../shows/hady-show";

/**
 * The standard ceiling for an automated film. A ceiling below it is honoured as given: that is how
 * the auto films are held to AUTO_FILM_MAX_SECONDS without a second duration function.
 */
export const MAX_AUTO_VIDEO_SECONDS = 60;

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
 * The cap refuses rather than truncates: resolveRenderDuration throws when the narration does not
 * fit, with the numbers in the message. A film cut short mid-ayah would be worse than a film that
 * failed at build where somebody can see it.
 *
 * It was 30 until 2026-12-20. The 30 came from that twenty-film sample, and it was being read as a
 * ceiling on the content rather than on the sample. Five prophets episodes carrying 42 to 46 seconds
 * of narration were refused three times each on 2026-12-20 and landed as failures. The cap is now
 * 60, which is MAX_AUTO_VIDEO_SECONDS, so the auto cap sits at that ceiling rather than below it,
 * and the clamp in autoFilmMaxSeconds refuses anything longer.
 *
 * The 60 is not his either, and a paragraph in render-duration.ts said it was until 21 December ("the
 * product owner's answer was that 30 is an old number"). No message from him sets it. It stands on
 * the sample, on the five episodes that failed at 30, and on the project's own standard ceiling.
 */
export const AUTO_FILM_MAX_SECONDS_DEFAULT = 60;

/**
 * A story carries a whole arc, so it gets its own ceiling. Al-Qasas alone runs from the river to the
 * sea, and cutting it to fit the short-format cap drops the verse people remember. Vertical video
 * runs to three minutes as a Short, so 90 seconds is not a format problem.
 *
 * It was declared as 90 and never honoured: the render's whitelist of allowed ceilings held only
 * 135, 120 and the quran ceiling, so a request for 90 was clamped to 60 and every story film was
 * made at the short-format cap. Declaring it here, in the table the whitelist reads, is what makes
 * it real.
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
 * admits Al-Jumu'ah at 285.048 s, which is the chapter the Friday slot asks for by name.
 *
 * It is also exactly where the P08 QA envelope stops: that envelope accepts at most 300 seconds, so
 * this bound and that envelope meet with no margin at all. The next person to move either number
 * should move them together, and the envelope is the one that binds first.
 *
 * This is NOT the auto ceiling. A recitation film is different content and this is a different
 * number for a different reason.
 */
export const QURAN_MAX_VIDEO_SECONDS = 300;

/** The hady programme's envelope, read from the show's own format rather than restated here. */
export const HADY_MAX_VIDEO_SECONDS = HADY_SHOW.episode.maxSeconds;

export type VideoDurationClass = "layl" | "hady" | "story" | "quran" | "auto";

export type VideoDurationCeilingRow = {
  /** The longest film the renderer will make for this class, and the value its whitelist accepts. */
  readonly renderEnvelopeSeconds: number;
  /** Set ONLY when the review must accept less than the renderer may produce. Say why here. */
  readonly reviewedCeiling?: { readonly seconds: number; readonly why: string };
  /** True for the class whose envelope is a measurement the environment may move (auto films). */
  readonly envelopeFromEnvironment?: boolean;
  /** One sentence a person can read: what this class is and why its number is what it is. */
  readonly note: string;
};

/**
 * One row per class. The reviewed ceiling is derived from the envelope unless a row says otherwise,
 * so a class cannot drift from its own renderer by accident - only by stating that it means to.
 */
export const VIDEO_DURATION_CEILINGS: Readonly<Record<VideoDurationClass, VideoDurationCeilingRow>> = {
  layl: {
    renderEnvelopeSeconds: LAYL_MAX_DURATION_SECONDS,
    note: "«مع ليل» - five minutes since 30 December. The 180-second ceiling before it was set for a 280-word script that never existed: every stored episode ran 121 to 127 seconds.",
  },
  hady: {
    renderEnvelopeSeconds: HADY_MAX_VIDEO_SECONDS,
    note: "«دقيقتين مع هادي» - the show's own episode maxSeconds, which is where the 135 came from all along.",
  },
  story: {
    renderEnvelopeSeconds: STORY_AUTO_VIDEO_SECONDS,
    note: "A whole arc in one film; declared as 90 since it was written, and honoured at the render only since this table.",
  },
  quran: {
    renderEnvelopeSeconds: QURAN_MAX_VIDEO_SECONDS,
    note: "A recitation film is one chapter; the length comes from the source's own duration distribution, not from a destination's limit.",
  },
  auto: {
    renderEnvelopeSeconds: AUTO_FILM_MAX_SECONDS_DEFAULT,
    envelopeFromEnvironment: true,
    note: "Everything else: a measured short-format ceiling the environment may lower, never raise past MAX_AUTO_VIDEO_SECONDS.",
  },
};

/**
 * Envelopes the render still accepts although no class uses them today.
 *
 * 120 was the layl envelope until 22 December. Rows written before that carry
 * `maxDurationSeconds: 120` and must keep rendering at 120 rather than being clamped to the
 * short-format cap - clamping them would shorten films that were legally made, which is a worse
 * outcome than an unused value in a whitelist.
 */
const LEGACY_RENDER_ENVELOPE_SECONDS: readonly number[] = [120];

/**
 * The ceiling the render reads, from AUTO_VIDEO_MAX_SECONDS so it can move without a deploy of the
 * constant. Anything outside 10-60 falls back to the default rather than being trusted: a typo in an
 * environment variable must not become a two-minute film or a zero-second one.
 */
export function autoFilmMaxSeconds(raw: string | number | null | undefined = process.env.AUTO_VIDEO_MAX_SECONDS): number {
  const value = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  if (!Number.isFinite(value) || value < 10 || value > MAX_AUTO_VIDEO_SECONDS) return AUTO_FILM_MAX_SECONDS_DEFAULT;
  return value;
}

/**
 * Which class of film this is, decided from the format the row declares rather than from whether its
 * source verification passed: a two-minute series is a two-minute series whether or not a source
 * check passed, and `sourceVerified` stays its own gate.
 */
export function resolveVideoDurationClass(input: {
  category: string | null | undefined;
  content: Record<string, unknown> | null | undefined;
  verifiedHadyEditorial: boolean;
}): VideoDurationClass {
  const content = input.content ?? {};
  if (content.workflow === "layl-program" && content.programId === LAYL_PROGRAM_ID) return "layl";
  if (input.verifiedHadyEditorial) return "hady";
  if (input.category === "quran") return "quran";
  if (input.category === "story") return "story";
  return "auto";
}

/** The longest film the renderer will make for this class. */
export function renderEnvelopeSeconds(videoClass: VideoDurationClass): number {
  const row = VIDEO_DURATION_CEILINGS[videoClass];
  return row.envelopeFromEnvironment ? autoFilmMaxSeconds() : row.renderEnvelopeSeconds;
}

/** The longest film the review will accept for this class: the envelope, unless the row says otherwise. */
export function reviewedCeilingSeconds(videoClass: VideoDurationClass): number {
  const row: VideoDurationCeilingRow = VIDEO_DURATION_CEILINGS[videoClass];
  return row.reviewedCeiling?.seconds ?? renderEnvelopeSeconds(videoClass);
}

/** Every envelope the render may be asked for: the table's, plus the ones already written into rows. */
export function allowedRenderEnvelopeSeconds(): readonly number[] {
  const fromTable = (Object.keys(VIDEO_DURATION_CEILINGS) as VideoDurationClass[])
    .map((videoClass) => VIDEO_DURATION_CEILINGS[videoClass].renderEnvelopeSeconds);
  return Array.from(new Set([...fromTable, ...LEGACY_RENDER_ENVELOPE_SECONDS])).sort((a, b) => a - b);
}
