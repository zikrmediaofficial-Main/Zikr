/**
 * How fast a ZIKR film is spoken, in one table, with the reason each number is what it is.
 *
 * WHY THIS FILE EXISTS
 *
 * On 30 December 2026 three files disagreed about the speed of a human voice, and every duration the
 * pipeline computed was therefore a guess that depended on which file asked:
 *
 *   - `render-duration.ts` read 11 characters a second and called it measured;
 *   - `programme-beats.ts` pinned 90 words a minute for the beat sheets;
 *   - `hady-show.ts` used 2.5 words a second - 150 words a minute - for the show's "calm delivery".
 *
 * The same 280-word Layl script was 187 seconds by one of them and 112 by another, which is why the
 * Layl word cap (280) and the Layl ceiling (180) did not agree: the cap was written against one rate
 * and the ceiling against another. Nothing was wrong with any single number; what was wrong is that
 * there were three homes and no statement of which one a reader should use.
 *
 * THE RULE
 *
 * One table. A rate is either measured on the pipeline's own audio or it is a choice, and the table
 * says which. A reader takes its rate from here and never writes a literal. A second measured rate is
 * added here with the measurement that produced it, not in the file that happens to need it.
 */
import { HADY_SHOW } from "../shows/hady-show";

export type NarrationRate = {
  /** The unit the estimate is computed in. */
  basis: "characters-per-second" | "words-per-second" | "words-per-minute";
  /** The value in that unit. */
  value: number;
  /** The same speed as words a minute, so two rates can be compared without arithmetic in the reader. */
  wordsPerMinute: number;
  /** Where the number came from: a measurement, or a decision and who made it. */
  source: string;
};

/**
 * Arabic runs about 5.5 characters to a word with the diacritics the narration keeps. This is the
 * conversion the table uses, and it is the only place that conversion is written down.
 */
export const CHARS_PER_WORD = 5.5;

/**
 * The measured rate: 11 characters a second, which is what the renderer's own audio lands on and what
 * the factory's budget has used since it was written.
 *
 * This is the rate every estimate in the pipeline uses unless a family states its own, because it is
 * the only one of the three that came from a measurement rather than from a decision.
 */
export const MEASURED_NARRATION_RATE: NarrationRate = {
  basis: "characters-per-second",
  value: 11,
  wordsPerMinute: Math.round(((11 * 60) / CHARS_PER_WORD) * 10) / 10,
  source: "measured on the renderer's own audio; the arithmetic the factory's duration budget has always used",
};

/**
 * The Hady show's calm delivery: 2.5 words a second, which is 150 words a minute.
 *
 * It is kept, not overruled, because a show that speaks slowly is a decision about how the show sounds
 * and this table is not the place to overrule it. What is recorded here, plainly, is that it is a
 * choice and not a measurement: it is 25% faster than the measured rate, so every Hady estimate is
 * optimistic by about a fifth and a Hady episode budgeted at 135 seconds will run nearer 170. Until
 * somebody measures the Hady host's audio, this is the number that should be believed last.
 */
export const HADY_NARRATION_RATE: NarrationRate = {
  basis: "words-per-second",
  value: 2.5,
  wordsPerMinute: 150,
  source: "chosen for the show's calm delivery (hady-show.ts); never measured, and 25% faster than the measured rate",
};

/** The table. A reader picks a row by name; nothing else in the codebase holds a speed. */
export const NARRATION_RATES = {
  measured: MEASURED_NARRATION_RATE,
  hady: HADY_NARRATION_RATE,
} as const;

export type NarrationRateName = keyof typeof NARRATION_RATES;

/** The rate a reader should use, by name. */
export function narrationRate(name: NarrationRateName = "measured"): NarrationRate {
  return NARRATION_RATES[name];
}

/** Seconds of audio a run of characters needs, at this rate. */
export function secondsForCharacters(characters: number, rate: NarrationRate = MEASURED_NARRATION_RATE): number {
  const count = Math.max(0, Number(characters) || 0);
  if (rate.basis === "characters-per-second") return count / rate.value;
  const words = count / CHARS_PER_WORD;
  return secondsForWords(words, rate);
}

/** Seconds of audio a run of words needs, at this rate. */
export function secondsForWords(words: number, rate: NarrationRate = MEASURED_NARRATION_RATE): number {
  const count = Math.max(0, Number(words) || 0);
  if (rate.basis === "words-per-second") return count / rate.value;
  if (rate.basis === "words-per-minute") return (count / rate.value) * 60;
  return secondsForCharacters(count * CHARS_PER_WORD, rate);
}

/** How many words fit in a number of seconds, at this rate. */
export function wordsForSeconds(seconds: number, rate: NarrationRate = MEASURED_NARRATION_RATE): number {
  const span = Math.max(0, Number(seconds) || 0);
  if (rate.basis === "words-per-second") return span * rate.value;
  if (rate.basis === "words-per-minute") return (span / 60) * rate.value;
  return (span * rate.value) / CHARS_PER_WORD;
}

/** The rate the Hady show speaks at, read from its own configuration so the show keeps its delivery. */
export function hadyNarrationRate(): NarrationRate {
  const wordsPerSecond = Number(HADY_SHOW.episode.wordsPerSecond) || HADY_NARRATION_RATE.value;
  return { ...HADY_NARRATION_RATE, value: wordsPerSecond, wordsPerMinute: Math.round(wordsPerSecond * 60 * 10) / 10 };
}
