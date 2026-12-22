/**
 * Per-ayah recitation files we ship ourselves.
 *
 * The bundled chapter set (bundled-quran-audio.ts) is forty chapter recordings, and a verse film
 * cut from one needs measured ayah boundaries inside that file. Those boundaries came from forced
 * alignment, they have to be re-measured whenever a file is replaced, and the alignment dumps are
 * not something this repository can produce on its own.
 *
 * A per-ayah file removes the measurement entirely: the file IS the verse, so the film's window is
 * the whole file - start 0, end its own duration - and there is no boundary to be wrong by 300 ms.
 * The files are small, they are bundled rather than fetched, and the reciter is the one the register
 * already declares for chapters 1-114 (quran-foundation-abdulbaset-murattal), so adding a verse is a
 * file plus one line here rather than a rights decision.
 *
 * The chapter path is untouched: it stays the way a whole-chapter film is made, and this is what a
 * verse film uses when the chapter has no measured timing.
 */
export const BUNDLED_QURAN_AYAH_RECITER = {
  code: "AbdulBasetMurattalQf",
  nameAr: "عبد الباسط عبد الصمد (مرتل)",
  nameEn: "AbdulBaset AbdulSamad (murattal)",
  registerId: "quran-foundation-abdulbaset-murattal",
  licence: "Quran Foundation Developer Terms",
  licenceUrl: "https://api-docs.quran.foundation/legal/developer-terms/",
  sourceUrl: "https://verses.quran.com/AbdulBaset/Murattal/mp3/",
} as const;

export type BundledQuranAyah = {
  surahId: number;
  ayahNumber: number;
  /** Path under public/. The file is shipped, never fetched during a render. */
  file: string;
  /** Measured from the shipped file with ffprobe, not declared by the source. */
  durationSeconds: number;
};

export const BUNDLED_QURAN_AYAH_AUDIO: readonly BundledQuranAyah[] = [
  // هادي week 1 quotes 21:83 ("الضر، وأنت أرحم") and its reflection names Ayyub, so the season's
  // first film is this verse. Surah 21 is not in the chapter set and has no measured boundaries;
  // these two files are the verse itself, from the reciter the register already clears.
  { surahId: 21, ayahNumber: 83, file: "audio/quran/ayah/021083.mp3", durationSeconds: 16.619208 },
  { surahId: 21, ayahNumber: 84, file: "audio/quran/ayah/021084.mp3", durationSeconds: 39.815958 },
];

const BY_AYAH = new Map(BUNDLED_QURAN_AYAH_AUDIO.map((entry) => [`${entry.surahId}:${entry.ayahNumber}`, entry]));

/** Our own address for a per-ayah file, distinct from the chapter scheme. */
export const BUNDLED_QURAN_AYAH_URL_SCHEME = "bundled-quran-ayah";

export function bundledQuranAyahEntry(surahId: number, ayahNumber: number): BundledQuranAyah | null {
  return BY_AYAH.get(`${surahId}:${ayahNumber}`) ?? null;
}

export function bundledQuranAyahAudioUrl(surahId: number, ayahNumber: number): string | null {
  const entry = bundledQuranAyahEntry(surahId, ayahNumber);
  if (!entry) return null;
  return `${BUNDLED_QURAN_AYAH_URL_SCHEME}://ayah/${String(surahId).padStart(3, "0")}${String(ayahNumber).padStart(3, "0")}`;
}

export function bundledQuranAyahLocalPath(surahId: number, ayahNumber: number): string | null {
  const entry = bundledQuranAyahEntry(surahId, ayahNumber);
  return entry ? `public/${entry.file}` : null;
}

export function bundledQuranAyahDurationSeconds(surahId: number, ayahNumber: number): number | null {
  return bundledQuranAyahEntry(surahId, ayahNumber)?.durationSeconds ?? null;
}

/** Reads back the surah and ayah a bundled per-ayah URL names, or null for anything else. */
export function parseBundledQuranAyahUrl(value: unknown): { surahId: number; ayahNumber: number } | null {
  if (typeof value !== "string") return null;
  const match = new RegExp(`^${BUNDLED_QURAN_AYAH_URL_SCHEME}://ayah/(\\d{3})(\\d{3})$`).exec(value.trim());
  if (!match) return null;
  const surahId = Number(match[1]);
  const ayahNumber = Number(match[2]);
  return bundledQuranAyahEntry(surahId, ayahNumber) ? { surahId, ayahNumber } : null;
}

/** The credit line a per-ayah film carries, in the same shape the chapter credit uses. */
export function bundledQuranAyahCaptionCredit(): string {
  return [
    `التلاوة: ${BUNDLED_QURAN_AYAH_RECITER.nameAr} — ${BUNDLED_QURAN_AYAH_RECITER.licence} ` +
      `(${BUNDLED_QURAN_AYAH_RECITER.licenceUrl})`,
  ].join("\n");
}
