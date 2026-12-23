import { comparableSourceText } from "./video-source-text-gate";
import { quranWindowOf, type MushafCorpus } from "./verse-gate";

/**
 * Does the narration speak the verse?
 *
 * On 2026-12-19 a film went out with the verse on the card and the verse in its narration: the
 * row's audio was `arabic_tts_narration`, ar-EG-ShakirNeural, and a synthetic voice recited
 * scripture on a channel whose subject is Quran. Both gates that existed missed it, for two
 * separate reasons. `assertApprovedAudioSource` only runs when a film plays a recitation file, and
 * this one plays none. The category gate keys on `category === "quran"` and the row said "other".
 * A third gate keyed on a label would be dodged by the next label.
 *
 * So this one reads the string that is actually handed to the voice, and decides what the film
 * carries from the film's own verse fields rather than from its category. It uses the same mushaf
 * corpus and the same folding as the card gate (`verse-gate.ts`), so the two cannot disagree about
 * what a verse is: the card gate measures what the card draws, this measures what the voice says,
 * and both measure it against the repository's mushaf.
 *
 * What it refuses is a reproduction, not a reference. A narration that names the surah and says
 * what the passage is about passes; a narration that says the passage's words does not, however
 * short the run and whether or not the film also opens with the basmala. The basmala and short
 * devotional phrases are allowed because they are not the span's text and appear in ordinary
 * narration - unless the span itself is that phrase, in which case the allowance is withdrawn.
 */

export type NarrationVerseVerdict =
  | { state: "match"; detail: string }
  | {
      state: "mismatch";
      detail: string;
      reasonAr: string;
      surahId: number;
      ayahNumber: number;
      reproduced: string;
    }
  | { state: "not_measured"; detail: string };

/**
 * How many consecutive words of an ayah a narration has to say before it counts as speaking it.
 *
 * Four, because a run that long cannot happen by accident in Arabic prose that is talking about a
 * passage rather than reciting it: the three re-cut narrations that replaced the defect share at
 * most two consecutive words with their own span, and those two are the surah's name. An ayah of
 * fewer than four words is caught by the whole-ayah rule below instead.
 */
export const NARRATION_RUN_WORDS = 4;

/**
 * Phrases that appear in ordinary narration and are not a reproduction of a span.
 *
 * Kept short on purpose. Every entry here is a hole in the gate, so each one has to be a phrase a
 * person writes without quoting scripture: the basmala that opens a film, and الحمد لله said in
 * passing. The allowance is withdrawn when the span itself is the phrase - see `isAllowlisted`.
 */
export const NARRATION_ALLOWED_PHRASES: readonly string[] = [
  "بسم الله الرحمن الرحيم",
  "الحمد لله",
];

/** The basmala the mushaf carries at the head of a chapter, in comparable words. */
const BASMALA_WORDS = wordsOf("بسم الله الرحمن الرحيم");

/**
 * Folding for this gate: the shared comparable form, plus the alef wasla.
 *
 * The mushaf writes «ٱللَّه» and a narration written by a person writes «الله»; the shared folding
 * leaves the wasla alone, so without this the same word is two tokens and a narration in ordinary
 * orthography would pass a gate meant to catch it. Caught by the basmala case: the corpus folds to
 * «بسم ٱلله ٱلرحمن ٱلرحيم» while the allowlist phrase folds to «بسم الله الرحمن الرحيم», and the
 * two never met.
 */
function fold(text: string): string {
  return comparableSourceText(text).replace(/\u0671/g, "\u0627");
}

function wordsOf(text: string): string[] {
  const normalised = fold(text);
  return normalised ? normalised.split(" ") : [];
}

/**
 * The ayah as it should be compared. The mushaf file carries the basmala at the head of the first
 * ayah of every chapter except At-Tawbah, and the card gate strips it for the same reason: a
 * comparison that kept it would refuse ayah 1 of every chapter for the basmala alone, which is the
 * one phrase this gate deliberately allows.
 */
function comparableAyah(surahId: number, ayahNumber: number, raw: string): string[] {
  const ayahWords = wordsOf(raw);
  if (ayahNumber !== 1 || surahId === 1 || surahId === 9) return ayahWords;
  const opensWithBasmala =
    ayahWords.length > BASMALA_WORDS.length &&
    ayahWords.slice(0, BASMALA_WORDS.length).join(" ") === BASMALA_WORDS.join(" ");
  return opensWithBasmala ? ayahWords.slice(BASMALA_WORDS.length) : ayahWords;
}

/** Whether the words a narration said are an allowed phrase rather than the span's own text. */
function isAllowlisted(matched: readonly string[], ayahWords: readonly string[]): boolean {
  const phrase = matched.join(" ");
  const allowed = NARRATION_ALLOWED_PHRASES.some(candidate => wordsOf(candidate).join(" ") === phrase);
  if (!allowed) return false;
  // The span is the phrase itself: a film whose verse IS «الحمد لله» may not say it in the
  // narration, because saying it is reciting that verse. The allowance covers the phrase in
  // ordinary prose, not the verse it happens to match.
  return ayahWords.join(" ") !== phrase;
}

/**
 * The longest run of consecutive narration words that matches the ayah in order, with allowed
 * phrases skipped. Returns the run and where it sits.
 */
function longestReproducedRun(
  narration: readonly string[],
  ayahWords: readonly string[],
): { length: number; at: number } {
  let best = { length: 0, at: -1 };
  for (let start = 0; start < ayahWords.length; start += 1) {
    for (let at = 0; at + (ayahWords.length - start) <= narration.length; at += 1) {
      let run = 0;
      while (
        start + run < ayahWords.length &&
        at + run < narration.length &&
        ayahWords[start + run] === narration[at + run]
      ) {
        run += 1;
      }
      if (run > best.length && !isAllowlisted(narration.slice(at, at + run), ayahWords)) {
        best = { length: run, at };
      }
    }
  }
  return best;
}

/**
 * The span a row names, read from the fields a film actually carries.
 *
 * `quranWindowOf` reads `sourceId` and `quranWindow`, which covers the rows that cite a verse. The
 * seven khatmah rows carried neither: their verses lived in a `quranAyahs` array, and a gate that
 * only asked `quranWindowOf` would have called them "no span" and passed them - the same shape of
 * hole as keying on a category, one field over. So the array is read here too, and a row whose
 * ayahs are all in one surah gets that surah's range.
 */
function spanOf(content: Record<string, unknown>): {
  surahId: number | null;
  fromAyah: number | null;
  toAyah: number | null;
} {
  const window = quranWindowOf(content);
  if (window.surahId != null && window.fromAyah != null) return window;
  const ayahs = content.quranAyahs;
  if (!Array.isArray(ayahs) || ayahs.length === 0) return window;
  const parsed = ayahs
    .map(entry => {
      const row = (entry ?? {}) as Record<string, unknown>;
      const surah = Number(row.surahId ?? row.surah_id);
      const ayah = Number(row.ayahNumber ?? row.ayah_number ?? row.ayah);
      return Number.isInteger(surah) && Number.isInteger(ayah) ? { surah, ayah } : null;
    })
    .filter((entry): entry is { surah: number; ayah: number } => entry !== null);
  if (!parsed.length) return window;
  const surahs = new Set(parsed.map(entry => entry.surah));
  if (surahs.size !== 1) return window;
  return {
    surahId: parsed[0]!.surah,
    fromAyah: Math.min(...parsed.map(entry => entry.ayah)),
    toAyah: Math.max(...parsed.map(entry => entry.ayah)),
  };
}

/**
 * The verdict for one row's narration.
 *
 * `content` is the row's content object; the span comes from `quranWindowOf`, which is the same
 * reader the card gate uses, so a row that names a span to one gate names it to both.
 */
export function checkNarrationSpeaksVerse(input: {
  text: string;
  content: Record<string, unknown> | null | undefined;
  corpus: MushafCorpus;
  runWords?: number;
}): NarrationVerseVerdict {
  const narration = wordsOf(String(input.text ?? ""));
  if (!narration.length) {
    return {
      state: "not_measured",
      detail: "the row carries no narration text, so there is nothing that could be spoken",
    };
  }
  const window = spanOf((input.content ?? {}) as Record<string, unknown>);
  if (window.surahId == null || window.fromAyah == null) {
    return {
      state: "not_measured",
      detail:
        "the row names no verse span (no surah and ayah, no quran-range source, no quranAyahs), so there is no verse for the narration to reproduce",
    };
  }
  const runWords = input.runWords ?? NARRATION_RUN_WORDS;
  const to = window.toAyah ?? window.fromAyah;
  let longest = { length: 0, at: -1, ayah: 0, words: [] as string[] };

  for (let ayahNumber = window.fromAyah; ayahNumber <= to; ayahNumber += 1) {
    const raw = input.corpus.ayah(window.surahId, ayahNumber);
    if (!raw) continue;
    const ayahWords = comparableAyah(window.surahId, ayahNumber, raw);
    if (!ayahWords.length) continue;

    const run = longestReproducedRun(narration, ayahWords);
    // The whole ayah said in order, even when it is shorter than the run threshold: a two-word
    // verse reproduced exactly is still the verse, and the run rule alone would let it through.
    const wholeAyah = ayahWords.length >= 2 && run.length === ayahWords.length;
    const spoken = wholeAyah || run.length >= runWords;
    if (spoken && run.length > longest.length) {
      longest = {
        length: run.length,
        at: run.at,
        ayah: ayahNumber,
        words: narration.slice(run.at, run.at + run.length),
      };
    }
  }

  if (longest.length === 0) {
    return {
      state: "match",
      detail: `the narration refers to ${window.surahId}:${window.fromAyah}${to !== window.fromAyah ? `-${to}` : ""} without saying its words (${narration.length} words checked against the span)`,
    };
  }

  const reproduced = longest.words.join(" ");
  const label = `${window.surahId}:${longest.ayah}`;
  return {
    state: "mismatch",
    detail: `the narration speaks ${label}: ${longest.length} consecutive words of the ayah appear in the voice track ("${reproduced}"). A synthetic voice must not recite scripture: the verse belongs on the card, and the narration refers to the passage instead.`,
    reasonAr: `الراوي في هذا الفيلم ينطق نص الآية ${label} («${reproduced}»)، والصوت الصناعي لا يتلو القرآن. الآية تُكتب على البطاقة، والتعليق يشير إلى الموضع دون أن ينطق نصه.`,
    surahId: window.surahId,
    ayahNumber: longest.ayah,
    reproduced,
  };
}

/**
 * The worker's sentence for a refused narration.
 *
 * The prefix is the worker's own ("quran video rejected:"), because `classifyRequestRejection`
 * treats that shape as terminal: a narration that speaks a verse will speak it again on the third
 * attempt, and a retry loop reports work in progress while a content gap sits there.
 */
export function narrationVerseRejectionMessage(verdict: Extract<NarrationVerseVerdict, { state: "mismatch" }>): string {
  return `quran video rejected: ${verdict.detail}`;
}
