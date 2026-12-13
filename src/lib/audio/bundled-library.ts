/**
 * Audio that ships inside the app itself, so it plays with no network at all.
 *
 * A file sitting in the repository proves nothing about the right to
 * redistribute it, so every entry here records the licence, the exact source
 * page and the attribution line that licence asks for. Nothing may be added to
 * this file until its licence has been read at the source.
 *
 * The adhan and the takbeerat are re-encoded copies (mono, 64 kbps, -16 LUFS)
 * of the source recordings. The recitation is a starter set of Al-Fatiha and
 * the short surahs of Juz 30; the rest of the mushaf keeps streaming from the
 * reciter CDN the reader already uses.
 */

export type BundledAudioKind = "adhan" | "takbeerat";

export type BundledAudio = {
  key: string;
  kind: BundledAudioKind;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  webUrl: string;
  durationSeconds: number;
  sourceUrl: string;
  sourceName: string;
  license: string;
  licenseUrl: string;
  attribution: string;
};

/**
 * Fajr adhan, recorded in Doha, Qatar between 2013 and 2014 by the uploader
 * and dedicated to the public domain. It is the full Fajr call: the tathwib
 * "الصلاة خير من النوم" is said twice after "حي على الفلاح", which is what
 * separates the Fajr adhan from the other four.
 */
export const FAJR_ADHAN: BundledAudio = {
  key: "adhan-fajr",
  kind: "adhan",
  title: "أذان الفجر — بالتثويب",
  titleEn: "Fajr adhan — with the tathwib",
  description: "أذان الفجر كاملًا مع التثويب (الصلاة خير من النوم)، تسجيل ميداني من الدوحة.",
  descriptionEn: "The full Fajr adhan with the tathwib (prayer is better than sleep), a field recording from Doha.",
  webUrl: "/audio/adhan-fajr.mp3",
  durationSeconds: 217.2,
  sourceUrl: "https://archive.org/details/adhan.recordings.from.doha.qatar",
  sourceName: "Internet Archive — Adhan Recordings from Doha, Qatar",
  license: "Public Domain Mark 1.0",
  licenseUrl: "http://creativecommons.org/publicdomain/mark/1.0/",
  attribution: "Recorded in Doha, Qatar (2013–2014); public domain dedication by the recordist",
};

/**
 * Eid takbeerat from the Grand Mosque in Makkah, published by Haramain
 * Recordings under a public domain dedication.
 */
export const EID_TAKBEERAT: BundledAudio = {
  key: "takbeerat-eid",
  kind: "takbeerat",
  title: "تكبيرات العيد",
  titleEn: "Eid takbeerat",
  description: "تكبيرات العيد بصوت مؤذني المسجد الحرام، تعمل بدون إنترنت.",
  descriptionEn: "Eid takbeerat in the voices of the muezzins of the Sacred Mosque, played without a connection.",
  webUrl: "/audio/takbeerat-eid.mp3",
  durationSeconds: 118.6,
  sourceUrl: "https://archive.org/details/EidTakbirBySheikhAliMullah",
  sourceName: "Internet Archive — Eid Takbir by Sheikh Ali Mullah (Haramain Recordings)",
  license: "Public Domain Mark (Public Domain Dedication and Certification)",
  licenseUrl: "http://creativecommons.org/licenses/publicdomain/",
  attribution: "Haramain Recordings (haramainrecordings.com)",
};

export type BundledRecitationSurah = {
  id: number;
  file: string;
  durationSeconds: number;
};

/**
 * Recitation by Aaqib Azeez (murattal, Hafs an Asim), released CC0 1.0 on
 * Wikimedia Commons by the uploader as their own recording.
 */
export const BUNDLED_RECITATION = {
  code: "AaqibAzeezOffline",
  nameAr: "عاقب عزيز — تلاوة مدمجة",
  nameEn: "Aaqib Azeez — bundled recitation",
  template: "/audio/quran",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Chapter_1,_Al-Fatiha_(Murattal)_-_Recitation_of_the_Holy_Qur%27an.mp3",
  sourceName: "Wikimedia Commons — Aaqib Azeez (uploaded by Atcovi)",
  license: "CC0 1.0",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  attribution: "Aaqib Azeez / عاقب عزيز",
  surahs: [
    { id: 1, file: "/audio/quran/001.mp3", durationSeconds: 58.8 },
    { id: 103, file: "/audio/quran/103.mp3", durationSeconds: 29.3 },
    { id: 104, file: "/audio/quran/104.mp3", durationSeconds: 61.9 },
    { id: 105, file: "/audio/quran/105.mp3", durationSeconds: 47.9 },
    { id: 106, file: "/audio/quran/106.mp3", durationSeconds: 39.8 },
    { id: 107, file: "/audio/quran/107.mp3", durationSeconds: 57.3 },
    { id: 108, file: "/audio/quran/108.mp3", durationSeconds: 26.6 },
    { id: 109, file: "/audio/quran/109.mp3", durationSeconds: 55.3 },
    { id: 110, file: "/audio/quran/110.mp3", durationSeconds: 41.7 },
    { id: 111, file: "/audio/quran/111.mp3", durationSeconds: 43.5 },
    { id: 112, file: "/audio/quran/112.mp3", durationSeconds: 25.4 },
    { id: 113, file: "/audio/quran/113.mp3", durationSeconds: 38.7 },
    { id: 114, file: "/audio/quran/114.mp3", durationSeconds: 43.8 },
  ] as readonly BundledRecitationSurah[],
} as const;

const BUNDLED_SURAH_FILES = new Map(
  BUNDLED_RECITATION.surahs.map(surah => [surah.id, surah.file]),
);

/** Local file for a bundled surah, or null when that surah still needs the network. */
export function bundledRecitationUrl(surahId: number): string | null {
  return BUNDLED_SURAH_FILES.get(surahId) ?? null;
}

export function isBundledRecitationSurah(surahId: number): boolean {
  return BUNDLED_SURAH_FILES.has(surahId);
}

export const BUNDLED_AUDIO_ITEMS: readonly BundledAudio[] = [FAJR_ADHAN, EID_TAKBEERAT];
