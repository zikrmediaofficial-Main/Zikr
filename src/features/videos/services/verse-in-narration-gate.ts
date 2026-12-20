/**
 * A verse must not be spoken by a synthetic voice outside a recitation film.
 *
 * What went wrong on 2026-12-20: three reflections were written with the verse they discuss quoted at
 * the top of the script. The films rendered, the automated QA passed them, and nothing in the pipeline
 * had an opinion - because every Quran check keys on `category === "quran"`, and these rows were
 * "other". The row's own audio record said `quranTtsAllowed: false` while a TTS voice read scripture.
 *
 * The rule is not about categories, it is about what comes out of the speaker: a film whose script
 * contains verse text must not have that text spoken by TTS. A quran film is a recitation and is
 * licensed for it; a reflection is not, and its narration refers to the passage instead.
 *
 * The comparison target is the span the row itself declares (`reviewedAgainstRange`, or a quran
 * window). That is where verse text is expected to appear, and it needs no corpus scan to check. A
 * film quoting a verse it never declared is outside this gate's reach; that gap is stated here rather
 * than papered over.
 */

export type SpokenVerseFinding = {
  /** The ayah (or the run of it) that the script speaks. */
  ayah: string;
  /** The words of the script that matched, so the refusal can quote the line to fix. */
  run: string;
  fromAyah: number;
  toAyah: number;
};

const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/gu;
const NON_WORD = /[^\p{L}\p{N}]+/gu;

/**
 * Letters and digits only, with the letter forms folded: diacritics, punctuation, spacing and case
 * cannot change a match, and neither can the spelling.
 *
 * The folding is not cosmetic. A mushaf writes «ٱلْإِنسَٰنَ» and a script writes «الإنسان»: same word,
 * different alef, one letter fewer. Comparing them raw made the first version of this gate miss a
 * verse quoted from the mushaf verbatim - found by the test, not by a film.
 */
const LETTER_FOLDS: Array<[RegExp, string]> = [
  [/[\u0623\u0625\u0622\u0671]/gu, "\u0627"], // أ إ آ ٱ -> ا
  [/\u0649/gu, "\u064A"], // ى -> ي
  [/\u0629/gu, "\u0647"], // ة -> ه
  [/\u0624/gu, "\u0648"], // ؤ -> و
  [/\u0626/gu, "\u064A"], // ئ -> ي
  [/\u0621/gu, ""], // bare hamza: القرآن / القرءان are one word written two ways
];

export function comparableWords(value: string): string[] {
  let text = (value ?? "").normalize("NFKC").replace(ARABIC_MARKS, "");
  for (const [pattern, replacement] of LETTER_FOLDS) text = text.replace(pattern, replacement);
  return text
    .replace(NON_WORD, " ")
    .trim()
    .toLowerCase()
    .split(" ")
    .filter(Boolean);
}

/**
 * How many consecutive words of a verse in a script count as speaking it.
 *
 * Four is the shortest run that is a verse fragment rather than a shared turn of phrase: Arabic
 * religious prose reuses two- and three-word formulas constantly («لا إله إلا»، «أقم الصلاة»), and a
 * gate that fired on those would refuse the very reflections this rule exists to allow. Four
 * consecutive words taken from one ayah, in the ayah's order, is the ayah being read out.
 */
export const SPOKEN_VERSE_RUN = 4;

/**
 * Quran text that is also ordinary speech, and must not trip the gate.
 *
 * The basmala opens most scripts in this project and it is ayah text; الحمد لله is ayah text and the
 * most common phrase in the language. A gate that refused those would refuse good films, and a gate
 * that refuses good films gets switched off - so the exemption is explicit and short, and it is a
 * list of phrases rather than a category of "probably fine".
 *
 * The list is deliberately narrow: each entry is a formula a person says, not a verse a person quotes.
 * It exempts the phrase, never the ayah around it - a script that opens with the basmala and then
 * reproduces the passage it discusses is still refused, which is the test that matters.
 */
export const SPOKEN_VERSE_ALLOWLIST: readonly string[] = [
  "بسم الله الرحمن الرحيم",
  "الحمد لله رب العالمين",
  "الحمد لله",
  "سبحان الله",
  "الله أكبر",
  "لا إله إلا الله",
  "أستغفر الله",
  "ما شاء الله",
  "إن شاء الله",
  "لا حول ولا قوة إلا بالله",
  "سبحان الله وبحمده",
  "اللهم صل على محمد",
];

const ALLOWED_SHINGLES = new Set(
  SPOKEN_VERSE_ALLOWLIST.flatMap((phrase) => {
    const words = comparableWords(phrase);
    const out: string[] = [];
    for (let size = 1; size <= words.length; size += 1) {
      for (let i = 0; i + size <= words.length; i += 1) out.push(words.slice(i, i + size).join(" "));
    }
    return out;
  }),
);

/** True when the matched words are a phrase a person says, not a verse a person quotes. */
function isAllowedPhrase(run: string): boolean {
  return ALLOWED_SHINGLES.has(comparableWords(run).join(" "));
}

/**
 * The consonant skeleton: the same words with the long vowels (ا و ي) removed.
 *
 * This is the second half of the spelling problem. A mushaf writes «ٱلْإِنسَٰنَ» - the medial alef is a
 * dagger alef, which is a mark, so it disappears with the diacritics - while a script writes «الإنسان»
 * with the alef as a letter. Folding the letter forms is not enough; the two words differ by a letter
 * that exists on one side only. Removing the long vowels from both sides makes them the same word, and
 * four consecutive skeleton words still cannot be a coincidence.
 */
function skeletonWords(words: readonly string[]): string[] {
  return words.map((word) => word.replace(/[\u0627\u0648\u064A]/gu, "")).filter(Boolean);
}

function shingles(words: readonly string[], size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i + size <= words.length; i += 1) out.push(words.slice(i, i + size).join(" "));
  return out;
}

/**
 * The first place the script speaks part of an ayah, or null.
 *
 * Whole-ayah matches are found by the same shingle test - an ayah of four words or more yields at
 * least one shingle - and short ayahs (fewer than four words) are compared whole, because a three-word
 * ayah read out is still the ayah.
 */
export function findSpokenVerse(input: {
  script: string;
  ayahs: Array<{ ayahNumber: number; text: string }>;
  fromAyah: number;
  toAyah: number;
}): SpokenVerseFinding | null {
  const scriptWords = comparableWords(input.script);
  if (scriptWords.length < SPOKEN_VERSE_RUN) return null;
  const scriptShingles = new Set(shingles(scriptWords, SPOKEN_VERSE_RUN));
  const scriptSkeleton = new Set(shingles(skeletonWords(scriptWords), SPOKEN_VERSE_RUN));

  for (const ayah of input.ayahs) {
    const ayahWords = comparableWords(ayah.text);
    if (ayahWords.length === 0) continue;
    // The skeleton comparison catches a verse written the way the mushaf writes it; the folded one
    // catches the way a person writes it. Either is the ayah being read out.
    if (skeletonWords(ayahWords).length >= SPOKEN_VERSE_RUN) {
      for (const shingle of shingles(ayahWords, SPOKEN_VERSE_RUN)) {
        const skeleton = skeletonWords(comparableWords(shingle)).join(" ");
        // The exemption applies to the skeleton path too, or the basmala would be refused by the one
        // comparison that is meant to catch a mushaf-spelled quote.
        if (skeleton && scriptSkeleton.has(skeleton) && !isAllowedPhrase(shingle)) {
          return { ayah: ayah.text, run: shingle, fromAyah: input.fromAyah, toAyah: input.toAyah };
        }
      }
    }
    if (ayahWords.length < SPOKEN_VERSE_RUN) {
      const whole = ayahWords.join(" ");
      if (scriptShingles.size > 0 && shingles(scriptWords, ayahWords.length).includes(whole) && !isAllowedPhrase(whole)) {
        return { ayah: ayah.text, run: whole, fromAyah: input.fromAyah, toAyah: input.toAyah };
      }
      continue;
    }
    for (const shingle of shingles(ayahWords, SPOKEN_VERSE_RUN)) {
      if (scriptShingles.has(shingle) && !isAllowedPhrase(shingle)) {
        return { ayah: ayah.text, run: shingle, fromAyah: input.fromAyah, toAyah: input.toAyah };
      }
    }
  }
  return null;
}

/** The span a request declares it was written against, or null when it declares none. */
export function declaredSpan(content: Record<string, unknown> | null | undefined): {
  surah: number;
  fromAyah: number;
  toAyah: number;
} | null {
  const c = content ?? {};
  const mark = c.reviewedAgainstRange;
  if (mark && typeof mark === "object" && !Array.isArray(mark)) {
    const m = mark as Record<string, unknown>;
    const fromAyah = Number(m.fromAyah);
    const toAyah = Number(m.toAyah);
    const surah = Number(c.surahId);
    if (Number.isInteger(fromAyah) && Number.isInteger(toAyah) && toAyah >= fromAyah && Number.isInteger(surah)) {
      return { surah, fromAyah, toAyah };
    }
  }
  const window = c.quranWindow;
  if (window && typeof window === "object" && !Array.isArray(window)) {
    const w = window as Record<string, unknown>;
    const surah = Number(w.surah ?? c.surahId);
    const fromAyah = Number(w.fromAyah);
    const toAyah = Number(w.toAyah);
    if (Number.isInteger(surah) && Number.isInteger(fromAyah) && Number.isInteger(toAyah)) {
      return { surah, fromAyah, toAyah };
    }
  }
  return null;
}

/**
 * Refuse a script that speaks a verse, in the words the operator reads on the row.
 *
 * A quran film is a recitation: its audio is the licensed recording, and the check does not apply.
 * Everything else refers to the passage and leaves the verse to the card.
 */
export function assertNoSpokenVerse(input: {
  category: string;
  content: Record<string, unknown> | null | undefined;
  script: string;
  ayahs: Array<{ ayahNumber: number; text: string }>;
}): void {
  if (input.category === "quran") return;
  const span = declaredSpan(input.content);
  if (!span || input.ayahs.length === 0) return;
  const finding = findSpokenVerse({ script: input.script, ayahs: input.ayahs, ...span });
  if (!finding) return;
  throw new Error(
    "النص يتلو آية بصوت اصطناعي: «" + finding.run + "» من الآيات " +
      finding.fromAyah + "–" + finding.toAyah +
      ". التلاوة لا تكون بالتعليق الصوتي؛ ضع الآية على البطاقة كنص، وأعد صياغة التعليق ليشير إلى المعنى بدل أن يتلوه.",
  );
}
