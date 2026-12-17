import { BUNDLED_QURAN_SURAH_IDS, bundledQuranAudioUrl } from "./bundled-quran-audio";
import { QURAN_AYAH_TIMINGS } from "./quran-ayah-windows";

/**
 * Why a verse may not be filmed, in one table.
 *
 * The manual quran path used to have two gates that never met, and each of them answered a refusal with
 * something that could not carry a reason: the lookup with `null` (five causes, one message blaming the
 * verse) and the create path with a rule about ayah 1 of a bundled surah. Measured on 2026-12-17: all 86
 * verses the composer offered existed, none of them could be filmed, and the page said the verse was not
 * there.
 *
 * Now the causes are named once, with one sentence and one status each, and everything that refuses a
 * verse reads them from here - the resolver in video-sources.ts, the verdict both manual doors call in
 * quran-ayah-film-gate.ts, and the studio's pre-submit warning. Nothing keeps a second copy of a sentence,
 * so the page cannot say one thing and the API another.
 *
 * The module is deliberately client-safe: no database, no filesystem, only the static catalogue and the
 * measured timings. That is what lets the studio import the same sentences the server returns.
 */

export type QuranAyahFilmRefusalCode =
  /** The surah or ayah number is not a reference at all. */
  | "invalid_reference"
  /** The reference is well formed and the store does not hold that verse. */
  | "verse_missing"
  /** The verse exists; this chapter has no bundled recitation to cut it from. */
  | "surah_has_no_recitation"
  /** The chapter has a recording, but nobody measured where its ayahs start and end. */
  | "surah_timings_not_measured"
  /** The film this request would make is the whole chapter, which is the film the worker already makes. */
  | "manual_would_duplicate_the_worker_film";

export type QuranAyahFilmRefusal = {
  code: QuranAyahFilmRefusalCode;
  /** What the page shows. Only verse_missing may say a verse is not there. */
  reasonAr: string;
  /** The status both doors answer with, so the lookup and the create path cannot disagree. */
  httpStatus: 400 | 404 | 409;
};

export const QURAN_AYAH_FILM_REFUSALS: Record<QuranAyahFilmRefusalCode, QuranAyahFilmRefusal> = {
  invalid_reference: {
    code: "invalid_reference",
    httpStatus: 400,
    reasonAr: "رقم السورة يجب أن يكون بين ١ و١١٤، ورقم الآية واحدًا أو أكثر.",
  },
  verse_missing: {
    code: "verse_missing",
    httpStatus: 404,
    reasonAr: "هذه الآية غير موجودة في المصحف: رقم الآية خارج عدد آيات سورتها.",
  },
  surah_has_no_recitation: {
    code: "surah_has_no_recitation",
    httpStatus: 409,
    reasonAr:
      "هذه السورة بلا تلاوة محفوظة بعد، فلا يمكن تصوير آية منها الآن. " +
      "التلاوة المرخّصة تغطي السور القصيرة فقط حتى تُضاف غيرها — والآية نفسها موجودة في المصحف، " +
      "فالناقص هو التلاوة لا النص.",
  },
  surah_timings_not_measured: {
    code: "surah_timings_not_measured",
    httpStatus: 409,
    reasonAr:
      "تلاوة هذه السورة محفوظة، لكن حدود آياتها غير مقيسة بعد، والمسار لا يقطع آية بحدس. " +
      "اختر آية من سورة قِيست حدود آياتها، أو اترك هذه السورة للعامل يصوّرها كاملة.",
  },
  manual_would_duplicate_the_worker_film: {
    code: "manual_would_duplicate_the_worker_film",
    httpStatus: 409,
    reasonAr:
      "هذا الطلب يُنتج فيلم السورة كاملة، وهو الفيلم نفسه الذي يصوّره العامل بالفعل. " +
      "اختر آية من سورة يصوّرها المسار آيةً آية.",
  },
};

/** The sentence and status for a code, from the table above. */
export function quranAyahFilmRefusal(code: QuranAyahFilmRefusalCode): QuranAyahFilmRefusal {
  return QURAN_AYAH_FILM_REFUSALS[code];
}

/**
 * Whether the reference itself is usable, and whether the store holds that verse.
 *
 * `hasVerse` is left out when only the numbers are being checked, so a caller cannot pass a `false` by
 * accident and get a missing-verse answer for a verse it never looked up.
 */
export function quranReferenceRefusal(input: {
  surahId: number;
  ayahNumber: number;
  hasVerse?: boolean;
}): QuranAyahFilmRefusalCode | null {
  const { surahId, ayahNumber } = input;
  if (
    !Number.isInteger(surahId) ||
    surahId < 1 ||
    surahId > 114 ||
    !Number.isInteger(ayahNumber) ||
    ayahNumber < 1
  ) {
    return "invalid_reference";
  }
  if (input.hasVerse === false) return "verse_missing";
  return null;
}

/**
 * Whether the recording we hold allows this verse to be cut out of it.
 *
 * Two different facts, two different sentences: a chapter with no bundled recitation needs a recording,
 * and a chapter with one whose boundaries were never measured needs a measurement. A boundary estimated
 * from text length would land mid-ayah, and a verse cut in half is the one failure this project must
 * never produce quietly.
 */
export function quranRecordingRefusal(input: {
  surahId: number;
  ayahNumber: number;
}): QuranAyahFilmRefusalCode | null {
  // A number that is not a reference is the validation's business, not this rule's.
  if (quranReferenceRefusal({ surahId: input.surahId, ayahNumber: input.ayahNumber }) === "invalid_reference") {
    return null;
  }
  if (!bundledQuranAudioUrl(input.surahId)) return "surah_has_no_recitation";
  const timings = QURAN_AYAH_TIMINGS.get(input.surahId);
  if (!timings?.some((entry) => entry.ayahNumber === input.ayahNumber)) return "surah_timings_not_measured";
  return null;
}

/**
 * Whether the film this request would make is the one the worker already makes.
 *
 * The worker films whole chapters of the twelve surahs in the bundled catalogue. A manual request that
 * would cover one of those chapters end to end is the same film under a second name, and the project
 * spent 2026-12-17 producing exactly that: thirty-six quran films, thirty of them on ayah 1, each valid
 * on its own so no gate caught them. A window of one verse inside a chapter is a different film and is
 * not refused here - which is why this rule no longer fires for every pick of a bundled surah.
 */
export function quranManualDuplicateRefusal(input: {
  surahId: number;
  fromAyah: number;
  toAyah: number;
  /** The chapter's ayah count, so a window that covers all of it can be recognised. */
  ayahCount: number;
}): QuranAyahFilmRefusalCode | null {
  if (!BUNDLED_QURAN_SURAH_IDS.includes(input.surahId)) return null;
  if (!Number.isInteger(input.ayahCount) || input.ayahCount < 1) return null;
  if (input.fromAyah === 1 && input.toAyah === input.ayahCount) {
    return "manual_would_duplicate_the_worker_film";
  }
  return null;
}

/**
 * The sentence the studio shows beside a pick, or null when the recording allows it.
 *
 * Same table as the API, so the operator reads the refusal while choosing rather than after writing a
 * title. It answers the recording question only: whether the verse exists is the server's answer, and the
 * studio learns it when it loads the verse.
 */
export function manualQuranFilmNotice(input: { surahId: number; ayahNumber: number }): string | null {
  const code = quranRecordingRefusal(input);
  return code ? QURAN_AYAH_FILM_REFUSALS[code].reasonAr : null;
}

/** The same answer as a sentence, for the submit guard. Kept as a name the studio already reads. */
export function manualQuranFilmRefusal(input: { surahId: number; ayahNumber: number }): string | null {
  return manualQuranFilmNotice(input);
}

/**
 * The line the studio shows above the picker: which verses this path can cut today.
 *
 * It used to be the sentence that closed the path. It is not a closure any more - fourteen chapters carry
 * measured boundaries - but it still has to say what the path can do, because a picker whose picks are
 * refused one click later is worse than no picker.
 */
export const MANUAL_QURAN_PATH_UNAVAILABLE_AR =
  "هذا المسار يصوّر آية واحدة من سورة قِيست حدود آياتها: يُقطع تسجيل السورة عند حدّي الآية المقيسين. " +
  "وآية من سورة لم تُقس بعد تُرفض بجملة تقول ذلك، ولا تُقدَّر لها حدود.";
