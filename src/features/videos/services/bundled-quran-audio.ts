/**
 * The only recitation the quran video category is allowed to use.
 *
 * The films and the worker were both built on per-ayah files from verses.quran.com, which
 * docs/audio/RECITATION_RIGHTS_RECORD_2026-12-12.md rejects by name: revocable developer
 * terms rather than a grant to us, and the source the blocked بدر and يونس films were built
 * on. The record's decision is Aaqib Azeez, CC0 1.0, on Wikimedia Commons, and the files it
 * names are already in this repository at public/audio/quran/.
 *
 * Those files are chapter recordings, not per-ayah files, and no ayah timings exist for
 * them: silencedetect finds no gaps in the recording at any threshold, so a verse cannot be
 * sliced out of one. So the quran category films a whole short surah rather than one ayah.
 * The card carries the surah, the audio recites that surah from its first ayah to its last,
 * and the two cannot disagree. Narrowing the category is deliberate; it is not a stop.
 *
 * A per-ayah CC0 set (the King Fahd Complex letter) or measured timings for these files
 * would let the category go back to one ayah per film. Until then this is the ceiling.
 */

import { quranTextCreditAr } from "@/features/social/services/quran-text-credit";
import { toArabicIndic } from "@/features/videos/services/arabic-numerals";

export const BUNDLED_QURAN_RECITER = {
  code: "AaqibAzeez",
  nameAr: "عاقب عزيز",
  nameEn: "Aaqib Azeez",
  licence: "CC0 1.0",
  licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  collectionUrl:
    "https://commons.wikimedia.org/wiki/Category:Recitations_of_the_Qur%27an_by_Aaqib_Azeez",
} as const;

export type BundledQuranSurah = {
  surahId: number;
  /** Public path inside this repository, relative to public/. */
  file: string;
  durationSeconds: number;
  ayahCount: number;
};

/**
 * Every bundled surah, with the length measured from the file itself.
 *
 * Al-Fatiha is here because it is the one surah in the set a reader expects first; the short
 * surahs carry the rest. At-Takwir is not, and the reason is in the ceiling below.
 */
export const BUNDLED_QURAN_AUDIO: readonly BundledQuranSurah[] = [
  { surahId: 1, file: "audio/quran/001.mp3", durationSeconds: 58.7755, ayahCount: 7 },
  { surahId: 103, file: "audio/quran/103.mp3", durationSeconds: 29.3355, ayahCount: 3 },
  { surahId: 105, file: "audio/quran/105.mp3", durationSeconds: 47.8824, ayahCount: 5 },
  { surahId: 106, file: "audio/quran/106.mp3", durationSeconds: 39.8106, ayahCount: 4 },
  { surahId: 107, file: "audio/quran/107.mp3", durationSeconds: 57.2604, ayahCount: 7 },
  { surahId: 108, file: "audio/quran/108.mp3", durationSeconds: 26.6449, ayahCount: 3 },
  { surahId: 109, file: "audio/quran/109.mp3", durationSeconds: 55.2751, ayahCount: 6 },
  { surahId: 110, file: "audio/quran/110.mp3", durationSeconds: 41.7224, ayahCount: 3 },
  { surahId: 111, file: "audio/quran/111.mp3", durationSeconds: 43.5461, ayahCount: 5 },
  { surahId: 112, file: "audio/quran/112.mp3", durationSeconds: 25.4433, ayahCount: 4 },
  { surahId: 113, file: "audio/quran/113.mp3", durationSeconds: 38.7396, ayahCount: 5 },
  { surahId: 114, file: "audio/quran/114.mp3", durationSeconds: 43.8073, ayahCount: 6 },
  // Added with the 90-second quran ceiling: same CC0 set, same reciter, measured from the Commons
  // file itself and recorded in approved-sources.json under bundled_copy.
  { surahId: 93, file: "audio/quran/093.mp3", durationSeconds: 82.416, ayahCount: 11 },
  { surahId: 94, file: "audio/quran/094.mp3", durationSeconds: 50.86, ayahCount: 8 },
  { surahId: 95, file: "audio/quran/095.mp3", durationSeconds: 75.703, ayahCount: 8 },
  // Al-Qadr, 52.637 seconds measured from the committed file. It was the last chapter in this CC0
  // set that fitted the old 90-second ceiling; the ceiling is 300 now and the chapters that were
  // out of reach are in the block below. Its Mujawwad sibling is promo-only; the promo rule is per
  // FILE, so this one is filmable and that one is not.
  { surahId: 97, file: "audio/quran/097.mp3", durationSeconds: 52.637, ayahCount: 5 },
  { surahId: 99, file: "audio/quran/099.mp3", durationSeconds: 71.758, ayahCount: 8 },
  { surahId: 100, file: "audio/quran/100.mp3", durationSeconds: 78.994, ayahCount: 11 },
  { surahId: 101, file: "audio/quran/101.mp3", durationSeconds: 73.874, ayahCount: 11 },
  { surahId: 102, file: "audio/quran/102.mp3", durationSeconds: 58.828, ayahCount: 8 },
  { surahId: 104, file: "audio/quran/104.mp3", durationSeconds: 61.936, ayahCount: 9 },
  // Added with the 300-second quran ceiling, which #954 set from this set's own measured durations:
  // 300 and not 240 because Al-Jumu'ah measures 285.048 s and the Friday slot asks for it by name.
  // Every duration below is measured from the committed file, and every file is registered per file
  // and SHA-1 in approved-sources.json under whole_surah_files, with its own record in
  // docs/audio/QURAN_BUNDLED_BATCH_*.md.
  //
  // Al-Jumu'ah 62 and Al-Munafiqun 63 are at the end of this list. They were held out until the film
  // drew an ayah marker on a continuation page: their ayahs run past two pages at 26x3, and measured on
  // 2026-12-18 page 10 of Al-Jumu'ah was the last line of ayah 5 with nothing on it saying so. The marker
  // landed, and the two chapters are named ayah by ayah in AYAHS_DRAWN_ACROSS_PAGES so the exception
  // stays a list rather than a rule. Al-Jumu'ah is the chapter the Friday slot asks for by name, so until
  // these two lines existed that slot could not film at all.
  // Al-Balad 90 and Al-Bayyina 98 were the last two of the sixteen and are in the block above: fetched on
  // the second attempt, when Wikimedia's rate limit lifted.
  { surahId: 75, file: "audio/quran/075.mp3", durationSeconds: 291.004, ayahCount: 40 },
  { surahId: 80, file: "audio/quran/080.mp3", durationSeconds: 246.753, ayahCount: 42 },
  { surahId: 81, file: "audio/quran/081.mp3", durationSeconds: 195.161, ayahCount: 29 },
  { surahId: 82, file: "audio/quran/082.mp3", durationSeconds: 146.359, ayahCount: 19 },
  { surahId: 84, file: "audio/quran/084.mp3", durationSeconds: 200.908, ayahCount: 25 },
  { surahId: 85, file: "audio/quran/085.mp3", durationSeconds: 174.576, ayahCount: 22 },
  { surahId: 86, file: "audio/quran/086.mp3", durationSeconds: 117.055, ayahCount: 17 },
  { surahId: 87, file: "audio/quran/087.mp3", durationSeconds: 126.198, ayahCount: 19 },
  { surahId: 88, file: "audio/quran/088.mp3", durationSeconds: 157.858, ayahCount: 26 },
  { surahId: 89, file: "audio/quran/089.mp3", durationSeconds: 239.935, ayahCount: 30 },
  { surahId: 90, file: "audio/quran/090.mp3", durationSeconds: 149.211, ayahCount: 20 },
  { surahId: 91, file: "audio/quran/091.mp3", durationSeconds: 108.904, ayahCount: 15 },
  { surahId: 92, file: "audio/quran/092.mp3", durationSeconds: 147.827, ayahCount: 21 },
  { surahId: 96, file: "audio/quran/096.mp3", durationSeconds: 125.858, ayahCount: 19 },
  { surahId: 98, file: "audio/quran/098.mp3", durationSeconds: 148.193, ayahCount: 8 },
  { surahId: 62, file: "audio/quran/062.mp3", durationSeconds: 285.048125, ayahCount: 11 },
  { surahId: 63, file: "audio/quran/063.mp3", durationSeconds: 293.486, ayahCount: 11 },
] as const;

/**
 * Nothing is bundled and excluded today. 104 used to be: it runs 61.9 seconds against the old
 * 60-second ceiling, and the 90-second quran ceiling made it filmable. An entry here is for a
 * chapter that is in the checkout but must not be filmed at all.
 */
export const BUNDLED_QURAN_EXCLUDED_SURAHS: readonly number[] = [] as const;

/** The surah ids the quran category may film today, in mushaf order. */
export const BUNDLED_QURAN_SURAH_IDS: readonly number[] = BUNDLED_QURAN_AUDIO.map((surah) => surah.surahId);

/**
 * Files held for the promo library only.
 *
 * The rule is per FILE, not per chapter, and that is the same rule the licence register uses: a
 * recording is what carries a licence, so a recording is what carries a use. The films may not use
 * any file listed here - a film recites the whole chapter, these are Mujawwad takes that run past
 * the ceiling, and resolveRenderDuration would refuse the render. A chapter may still be filmable
 * from a different file: Al-Qadr 97 is, from its 52.6-second Murattal recording, while its
 * Mujawwad take below stays in the promo library. This list says which FILES a film may not use;
 * whether a chapter is filmable is decided by BUNDLED_QURAN_AUDIO and the ceiling, never here, so a
 * chapter can have a promo take below and a filmable recording elsewhere in the same store. They are
 * in the same store because the promos
 * cut a twenty-second bed out of the same CC0 recording, and one store means one provenance.
 * Adding one of these FILES to the filmable list would give the worker a file that refuses at
 * render time - the test below is what catches it.
 *
 * Al-Ahzab, Az-Zumar and Ar-Rahman are not vendored: their chapter files are 78.9, 66.5 and
 * 27.3 MB against a repository size gate of 34 MB. Their beds were cut from the same Commons
 * files and the manifest records the file URL for each.
 */
export const PROMO_ONLY_QURAN_AUDIO: readonly { surahId: number; file: string; style: string }[] = [
  { surahId: 96, file: "audio/quran/096-mujawwad.mp3", style: "Mujawwad" },
  { surahId: 97, file: "audio/quran/097-mujawwad.mp3", style: "Mujawwad" },
];

export function promoOnlyQuranFile(surahId: number): string | null {
  return PROMO_ONLY_QURAN_AUDIO.find((entry) => entry.surahId === surahId)?.file ?? null;
}

const BY_SURAH = new Map(BUNDLED_QURAN_AUDIO.map((surah) => [surah.surahId, surah]));

/**
 * A URL-shaped identity for a bundled file.
 *
 * It is deliberately not an https URL: the worker must read the file from the checkout
 * rather than fetch it over the network, because the site sits behind a bot filter that
 * would refuse the worker's own request and fail every render. The scheme makes that
 * impossible to forget and it is what the row records as the audio it used.
 */
export const BUNDLED_QURAN_URL_SCHEME = "bundled-quran";

export function bundledQuranAudioUrl(surahId: number): string | null {
  return BY_SURAH.has(surahId) ? `${BUNDLED_QURAN_URL_SCHEME}://surah/${String(surahId).padStart(3, "0")}` : null;
}

export function bundledQuranSurahIdFromAudioUrl(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = new RegExp(`^${BUNDLED_QURAN_URL_SCHEME}://surah/(\\d{3})$`).exec(value.trim());
  if (!match) return null;
  const surahId = Number(match[1]);
  return BY_SURAH.has(surahId) ? surahId : null;
}

export function bundledQuranFile(surahId: number): string | null {
  return BY_SURAH.get(surahId)?.file ?? null;
}

/** Absolute path inside the checkout, for the worker's local copy step. */
export function bundledQuranLocalPath(surahId: number): string | null {
  const file = bundledQuranFile(surahId);
  return file ? `public/${file}` : null;
}

export function bundledQuranDurationSeconds(surahId: number): number | null {
  return BY_SURAH.get(surahId)?.durationSeconds ?? null;
}

export function bundledQuranAyahCount(surahId: number): number | null {
  return BY_SURAH.get(surahId)?.ayahCount ?? null;
}

/**
 * What the card says for a bundled surah: its name and its ayah range, and no body text.
 *
 * It used to show the surah's own text whenever that fit inside a 300 character ceiling, and
 * the name and range otherwise. The ceiling answered the wrong question - whether the text fits
 * a card - and the caption gate answers the one that matters: whether the renderer places every
 * diacritic where the face puts it. It refused an Arabic caption on 2026-12-15 with 13 of 28
 * marks detached, and a Quran verse drawn that way must not publish. A card carrying the name
 * and range has almost no marks to detach, and the recitation plays the whole surah regardless,
 * so the card never names a verse the audio is not playing.
 */
export function bundledQuranCardText(input: {
  surahNameAr: string;
  ayahCount: number;
}): string {
  // Both ends of the range go through the one formatter. This used to write a literal ١ and then
  // `toLocaleString("ar-EG")` for the other end, which produced «الآيات ١-7» on a published film: the
  // first number Arabic-Indic, the second Latin, in the same phrase. #942 fixed exactly this shape
  // everywhere it looked, and missed the range because it formatted a standalone number.
  const last = Math.max(1, input.ayahCount);
  return `سورة ${input.surahNameAr}، الآيات ${toArabicIndic(1)}-${toArabicIndic(last)}`;
}

/**
 * The credit that travels with a bundled recitation, in the video and in the caption.
 *
 * Two licences, two lines, because they are two different rights: the recording is Aaqib Azeez CC0, and the text
 * being recited is Tanzil's under CC BY 3.0. Crediting the reciter alone left the text unattributed, which is the
 * condition of the licence we render it under.
 */
export function bundledQuranCaptionCredit(): string {
  return [
    `التلاوة: ${BUNDLED_QURAN_RECITER.nameAr} — ${BUNDLED_QURAN_RECITER.licence} ` +
      `(${BUNDLED_QURAN_RECITER.licenceUrl})`,
    quranTextCreditAr(),
  ].join("\n");
}
