/**
 * The gate a measured ayah timing has to pass before any film is cut from it.
 *
 * A timing comes from a speech aligner listening to the recording, and an aligner mishears. Measured
 * on surah 105 it wrote «الرحين» for «الرحيم», «يدعى» for «يجعل», «مأكل» for «مأكول», and joined the
 * two words «تر كيف» into one token «تركي». None of those is a real error in the recording, and none
 * of them should cost us a chapter - but an aligner that mishears those four things can also mishear
 * a whole ayah, and a timing taken from a misheard ayah cuts the verse. We cannot tell the two apart
 * by looking at the numbers, so we compare the heard words to the mushaf text of the chapter: a
 * chapter whose words are not found, in order, in the mushaf is refused rather than cut, and the
 * ayahs it could not place are printed so the hand-measurement list writes itself.
 *
 * The comparison is deliberately forgiving about spelling and unforgiving about structure: letters
 * that Arabic writes more than one way are folded, a token that swallowed its neighbour is allowed to
 * match both of them, and the word order has to survive. Forgiving spelling keeps a real chapter in;
 * the order requirement is what keeps a different chapter out, which is why the threshold is set from
 * measurements of true and false matches rather than picked.
 *
 * WHY A WORD IS MATCHED ON ITS LETTERS AND NOT ON ITS WHOLE SHAPE. Requiring a heard token to be 75%
 * the same word refused Al-Balad 90 - score 0.814, ayah 11 matched 0 of 3 words - while every word of
 * that ayah was in the recording: «فلا اقتحم العقبة» came back as «فلقت حمل عقبه», and «العقبة» lost
 * only its article. A matcher that cannot see a mangled word does not merely refuse good chapters: it
 * also accepts whatever the score happens to land on, which is how the same run produced ayah 13
 * starting at 85.04s before ayah 12 ended at 86.18s. So a word now matches on the share of its
 * letters the token contains, in order, and on its form with the leading particles an aligner drops
 * («وللآخرة» heard as «آخرة»). The order requirement and the merge allowance are unchanged, and the
 * floor is still measured rather than guessed.
 */
export type HeardWord = {
  startSeconds: number;
  endSeconds: number;
  text: string;
};

export type MushafAyah = {
  ayahNumber: number;
  text: string;
};

export type AyahAlignment = {
  ayahNumber: number;
  /** Where the first and last word the aligner placed for this ayah were heard. */
  heardStartSeconds: number;
  heardEndSeconds: number;
  /**
   * Where the film should start and end this ayah: halfway into the breath on either side of the
   * words that were heard. A cut at the last heard word would truncate the verse whenever the aligner
   * dropped the ayah's final word, and a cut at the first heard word would start mid-verse the same
   * way, so the boundary is taken in the silence instead of at a word.
   */
  cutStartSeconds: number;
  cutEndSeconds: number;
  /** Mushaf words of this ayah that the recording was found to contain. */
  matchedWords: number;
  mushafWords: number;
};

export type AlignmentVerdict =
  | {
      ok: true;
      /** Matched mushaf words over all mushaf words in the chapter, 0 to 1. */
      score: number;
      ayahs: readonly AyahAlignment[];
      unconfirmedAyahs: readonly number[];
    }
  | {
      ok: false;
      reason: string;
      score: number;
      ayahs: readonly AyahAlignment[];
      unconfirmedAyahs: readonly number[];
    };

/** Below this, the recording is not this chapter. Set from measurement, not taste. */
export const QURAN_ALIGNMENT_MIN_SCORE = 0.6;
/** Two words count as the same word at or above this letter-level similarity. */
const FUZZY_SIMILARITY = 0.75;
const MATCH_EXACT = 3;
const MATCH_FUZZY = 2;
const MATCH_MERGED = 2;
/** Enough letters in the right order to place the word, but not enough to call it the same word. */
const MATCH_COVERAGE = 1.5;
/** Share of the shorter word's letters a token must contain, in order, to place it. */
const COVERAGE_FLOOR = 0.8;
const COVERAGE_MIN_LETTERS = 4;
const GAP = -1;
const MISMATCH = -2;

const FOLD: Record<string, string> = {
  "\u0623": "\u0627", // أ
  "\u0625": "\u0627", // إ
  "\u0622": "\u0627", // آ
  "\u0671": "\u0627", // ٱ
  "\u0649": "\u064A", // ى
  "\u0626": "\u064A", // ئ
  "\u0624": "\u0648", // ؤ
  "\u0629": "\u0647", // ة
};

/**
 * Folds a written word to the letters that survive an aligner's spelling: no vowel marks, no Quranic
 * annotation, one alef, one ya, ta marbuta written as ha, and no bare hamza.
 */
export function normaliseQuranWord(word: string): string {
  let out = "";
  for (const char of word.normalize("NFC")) {
    const folded = FOLD[char] ?? char;
    if (folded === "\u0621") continue;
    const code = folded.codePointAt(0) ?? 0;
    if (code >= 0x0621 && code <= 0x064a) out += folded;
  }
  return out;
}

function tokenise(text: string): string[] {
  return text
    .split(/[\s\u00A0]+/)
    .map(normaliseQuranWord)
    .filter((word) => word.length > 0);
}

function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length === 0 || b.length === 0) return 0;
  const previous = new Array<number>(b.length + 1);
  const current = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) previous[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) previous[j] = current[j];
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length);
}

/**
 * Leading particles an aligner keeps, drops or runs into the word: «وللآخرة» heard as «آخرة», «وبالبلد»
 * as «البلد». Only the front of the word is stripped, and never down to fewer than two letters, so a
 * particle is not allowed to turn one word into another.
 */
const PARTICLES = ["وال", "فال", "بال", "كال", "لل", "ال", "و", "ف", "ب", "ك", "ل"];

function withoutParticles(word: string): string[] {
  const forms = new Set<string>([word]);
  for (const first of PARTICLES) {
    if (!word.startsWith(first) || word.length - first.length < 2) continue;
    const once = word.slice(first.length);
    forms.add(once);
    for (const second of PARTICLES) {
      if (once.startsWith(second) && once.length - second.length >= 2) forms.add(once.slice(second.length));
    }
  }
  return [...forms];
}

function longestCommonLetters(a: string, b: string): number {
  if (a.length === 0 || b.length === 0) return 0;
  const previous = new Array<number>(b.length + 1).fill(0);
  const current = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = a[i - 1] === b[j - 1] ? previous[j - 1] + 1 : Math.max(previous[j], current[j - 1]);
    }
    for (let j = 0; j <= b.length; j += 1) previous[j] = current[j];
  }
  return previous[b.length];
}

/**
 * How well a heard token stands for a mushaf word: the same word, a near miss, the same word with its
 * particles gone, or enough of its letters in the right order. Anything else is a mismatch.
 */
function wordMatch(expected: string, heard: string): number {
  if (expected === heard) return MATCH_EXACT;
  if (similarity(expected, heard) >= FUZZY_SIMILARITY) return MATCH_FUZZY;
  for (const form of withoutParticles(expected)) {
    for (const other of withoutParticles(heard)) {
      if (form === other || similarity(form, other) >= FUZZY_SIMILARITY) return MATCH_FUZZY;
    }
  }
  const shared = longestCommonLetters(expected, heard);
  const shorter = Math.min(expected.length, heard.length);
  if (
    shared >= COVERAGE_MIN_LETTERS &&
    shorter > 0 &&
    shared / shorter >= COVERAGE_FLOOR &&
    expected[0] === heard[0]
  ) {
    return MATCH_COVERAGE;
  }
  // A short word the token swallowed whole: «لها» heard inside «حالها», where the aligner ran «أوحى لها»
  // together. All of its letters have to be there, in order, and it has to be long enough that a two-letter
  // particle cannot match half the mushaf.
  if (shorter >= 3 && shared === shorter) return MATCH_COVERAGE;
  return MISMATCH;
}

/**
 * A token that swallowed two words. Stricter than a single word: the whole joined phrase has to look
 * like the token, or the merge allowance starts placing words that were never said.
 */
function mergedMatch(joined: string, heard: string): boolean {
  if (similarity(joined, heard) >= FUZZY_SIMILARITY) return true;
  for (const form of withoutParticles(joined)) {
    for (const other of withoutParticles(heard)) {
      if (form === other || similarity(form, other) >= FUZZY_SIMILARITY) return true;
    }
  }
  return false;
}

type MushafToken = { word: string; ayahNumber: number };
type MatchedPair = { heardIndex: number; mushafIndices: number[] };

/**
 * Orders the heard words against the mushaf words, allowing a heard token to stand for two mushaf
 * words (the «تر كيف» / «تركي» merge) but never for a word out of order.
 */
function alignSequences(heard: readonly string[], mushaf: readonly MushafToken[]): MatchedPair[] {
  const n = heard.length;
  const m = mushaf.length;
  const score: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i += 1) score[i][0] = i * GAP;
  for (let j = 1; j <= m; j += 1) score[0][j] = j * GAP;

  const step = (i: number, j: number): number => {
    const single = wordMatch(mushaf[j - 1].word, heard[i - 1]);
    let best = score[i - 1][j - 1] + single;
    if (j >= 2) {
      const joined = mushaf[j - 2].word + mushaf[j - 1].word;
      if (mergedMatch(joined, heard[i - 1])) best = Math.max(best, score[i - 1][j - 2] + MATCH_MERGED);
    }
    return Math.max(best, score[i - 1][j] + GAP, score[i][j - 1] + GAP);
  };

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) score[i][j] = step(i, j);
  }

  const pairs: MatchedPair[] = [];
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const single = wordMatch(mushaf[j - 1].word, heard[i - 1]);
    const diagonal = score[i - 1][j - 1] + single;
    const mergedScore =
      j >= 2 && mergedMatch(mushaf[j - 2].word + mushaf[j - 1].word, heard[i - 1])
        ? score[i - 1][j - 2] + MATCH_MERGED
        : Number.NEGATIVE_INFINITY;
    if (single !== MISMATCH && diagonal === score[i][j]) {
      pairs.push({ heardIndex: i - 1, mushafIndices: [j - 1] });
      i -= 1;
      j -= 1;
    } else if (mergedScore === score[i][j]) {
      pairs.push({ heardIndex: i - 1, mushafIndices: [j - 2, j - 1] });
      i -= 1;
      j -= 2;
    } else if (score[i - 1][j] >= score[i][j - 1]) {
      i -= 1;
    } else {
      j -= 1;
    }
  }
  return pairs.reverse();
}

/**
 * Reads the recording against the mushaf. Returns the ayah boundaries it could place, the share of
 * the chapter's words it found, and - when the chapter is refused - the ayahs it could not place.
 */
export function checkQuranAlignment(input: {
  surahId: number;
  ayahs: readonly MushafAyah[];
  heard: readonly HeardWord[];
  minScore?: number;
}): AlignmentVerdict {
  const minScore = input.minScore ?? QURAN_ALIGNMENT_MIN_SCORE;
  const ordered = [...input.ayahs].sort((a, b) => a.ayahNumber - b.ayahNumber);
  if (ordered.length === 0) {
    return { ok: false, reason: `surah ${input.surahId} has no mushaf text to check against`, score: 0, ayahs: [], unconfirmedAyahs: [] };
  }
  const heardWords = input.heard.filter((word) => normaliseQuranWord(word.text).length > 0);
  if (heardWords.length === 0) {
    return { ok: false, reason: `surah ${input.surahId}: the aligner heard no words in the recording`, score: 0, ayahs: [], unconfirmedAyahs: ordered.map((a) => a.ayahNumber) };
  }

  const mushafTokens: MushafToken[] = [];
  for (const ayah of ordered) {
    for (const word of tokenise(ayah.text)) mushafTokens.push({ word, ayahNumber: ayah.ayahNumber });
  }
  const heardTokens = heardWords.map((word) => normaliseQuranWord(word.text));
  const pairs = alignSequences(heardTokens, mushafTokens);

  const matchedPerAyah = new Map<number, number>();
  const heardRangePerAyah = new Map<number, { first: number; last: number }>();
  for (const pair of pairs) {
    for (const index of pair.mushafIndices) {
      const ayahNumber = mushafTokens[index].ayahNumber;
      matchedPerAyah.set(ayahNumber, (matchedPerAyah.get(ayahNumber) ?? 0) + 1);
      const range = heardRangePerAyah.get(ayahNumber);
      heardRangePerAyah.set(ayahNumber, {
        first: range ? Math.min(range.first, pair.heardIndex) : pair.heardIndex,
        last: range ? Math.max(range.last, pair.heardIndex) : pair.heardIndex,
      });
    }
  }

  const mushafWordsPerAyah = new Map<number, number>();
  for (const token of mushafTokens) {
    mushafWordsPerAyah.set(token.ayahNumber, (mushafWordsPerAyah.get(token.ayahNumber) ?? 0) + 1);
  }

  /** Halfway between two neighbouring heard words: the middle of the breath between two ayahs. */
  const between = (leftEnd: number, rightStart: number): number =>
    Number.isFinite(leftEnd) && Number.isFinite(rightStart) ? (leftEnd + rightStart) / 2 : rightStart;

  const ayahs: AyahAlignment[] = ordered.map((ayah) => {
    const range = heardRangePerAyah.get(ayah.ayahNumber);
    const matchedWords = matchedPerAyah.get(ayah.ayahNumber) ?? 0;
    if (!range) {
      return {
        ayahNumber: ayah.ayahNumber,
        heardStartSeconds: 0,
        heardEndSeconds: 0,
        cutStartSeconds: 0,
        cutEndSeconds: 0,
        matchedWords: 0,
        mushafWords: mushafWordsPerAyah.get(ayah.ayahNumber) ?? 0,
      };
    }
    const first = heardWords[range.first];
    const last = heardWords[range.last];
    const after = range.last + 1 < heardWords.length ? heardWords[range.last + 1] : undefined;
    return {
      ayahNumber: ayah.ayahNumber,
      heardStartSeconds: first.startSeconds,
      heardEndSeconds: last.endSeconds,
      cutStartSeconds: 0,
      cutEndSeconds: after ? between(last.endSeconds, after.startSeconds) : last.endSeconds,
      matchedWords,
      mushafWords: mushafWordsPerAyah.get(ayah.ayahNumber) ?? 0,
    };
  });

  // A cut starts where the previous one ended, not at this ayah's first matched word. The tokens between
  // the two are words the aligner heard but could not place, and they belong to the ayah that follows: a
  // particle it split off («وللآخرة» heard as «ولل» then «آخرة») or a word it mangled past recognition. Placing
  // the start at the first matched word instead clips them, which is how Al-Baqarah's neighbour surahs lost
  // their opening words - Ad-Duha 93 cut ayah 4 at 23.72s with «آخرة» heard at 22.58, and Quraysh 106 cut ayah 2
  // at 14.06s with «إيلافهم» heard at 11.70.
  for (let index = 1; index < ayahs.length; index += 1) {
    const previous = ayahs[index - 1];
    if (previous.cutEndSeconds > 0) {
      ayahs[index] = { ...ayahs[index], cutStartSeconds: previous.cutEndSeconds };
    }
  }

  const matchedTotal = ayahs.reduce((sum, ayah) => sum + ayah.matchedWords, 0);
  const score = mushafTokens.length === 0 ? 0 : matchedTotal / mushafTokens.length;
  const unconfirmedAyahs = ayahs.filter((ayah) => ayah.matchedWords === 0).map((ayah) => ayah.ayahNumber);

  if (score < minScore) {
    return {
      ok: false,
      reason:
        `surah ${input.surahId}: only ${Math.round(score * 100)}% of the chapter's words were found in the recording ` +
        `(floor ${Math.round(minScore * 100)}%), so this is not this chapter's recitation and no timing can be taken from it`,
      score,
      ayahs,
      unconfirmedAyahs,
    };
  }
  if (unconfirmedAyahs.length > 0) {
    return {
      ok: false,
      reason:
        `surah ${input.surahId}: the words of ayah ${unconfirmedAyahs.join(", ")} were not found in the recording, ` +
        "so those boundaries cannot be placed and the chapter needs hand measurement",
      score,
      ayahs,
      unconfirmedAyahs,
    };
  }
  for (let index = 1; index < ayahs.length; index += 1) {
    if (ayahs[index].cutStartSeconds < ayahs[index - 1].cutStartSeconds) {
      return {
        ok: false,
        reason: `surah ${input.surahId}: ayah ${ayahs[index].ayahNumber} was heard before ayah ${ayahs[index - 1].ayahNumber}, so the order did not survive the check`,
        score,
        ayahs,
        unconfirmedAyahs,
      };
    }
  }
  return { ok: true, score, ayahs, unconfirmedAyahs: [] };
}
