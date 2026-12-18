/**
 * The 30 juz of the mushaf, as reading data.
 *
 * The ayah text ships with the app (it is what the prerendered HTML is made of);
 * the tafsir does not, because all 30 juz of it is 4.5 MB and the worker has to
 * start fast. It is served from /tafsir/juz/NNN.json as a static asset instead.
 */
export type JuzAyah = { s: number; a: number; t: string };
export type JuzSurah = { id: number; name: string; slug: string; page: number | null; basmala?: boolean };
export type JuzContent = { ayahs: JuzAyah[]; surahs: JuzSurah[] };

export const TOTAL_JUZ = 30;

export function isValidJuz(juz: number): boolean {
  return Number.isInteger(juz) && juz >= 1 && juz <= TOTAL_JUZ;
}

import { toArabicDigits } from "./arabic-digits";

export { toArabicDigits };

const JUZ_ORDINALS = [
  "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر",
  "الحادي عشر", "الثاني عشر", "الثالث عشر", "الرابع عشر", "الخامس عشر", "السادس عشر", "السابع عشر",
  "الثامن عشر", "التاسع عشر", "العشرون", "الحادي والعشرون", "الثاني والعشرون", "الثالث والعشرون",
  "الرابع والعشرون", "الخامس والعشرون", "السادس والعشرون", "السابع والعشرون", "الثامن والعشرون",
  "التاسع والعشرون", "الثلاثون",
];

export function juzOrdinal(juz: number): string {
  return JUZ_ORDINALS[juz - 1] ?? toArabicDigits(juz);
}

let cache: Record<string, JuzContent> | null = null;

/**
 * Read from disk, once, during the prerender.
 *
 * This used to be `await import("../../../content/tafsir/juz-ayahs.json")`, which put the 1.5 MB
 * file in the Worker's module graph - webpack inlines a JSON import whether or not the file is
 * traced, so the deploy measured 35.41 MB against a 34 MB budget. Every caller is force-static, so
 * the read only ever happens in Node at build time; the Worker never asks for it, and if it ever
 * does it gets this sentence rather than a missing module.
 */
async function juzBundle(): Promise<Record<string, JuzContent>> {
  if (!cache) {
    try {
      const { readFileSync } = await import("node:fs");
      const { join } = await import("node:path");
      const path = join(process.cwd(), "content/tafsir/juz-ayahs.json");
      cache = JSON.parse(readFileSync(path, "utf8")) as Record<string, JuzContent>;
    } catch (error) {
      throw new Error(
        "juz reading data is prerender-only and is read from disk at build time: the route that called readJuz* must be force-static with dynamicParams = false",
        { cause: error },
      );
    }
  }
  return cache;
}

export async function readJuz(juz: number): Promise<JuzContent> {
  if (!isValidJuz(juz)) throw new Error(`juz out of range: ${juz}`);
  const entry = (await juzBundle())[String(juz)];
  if (!entry) throw new Error(`juz missing from the bundle: ${juz}`);
  return entry;
}

export async function readJuzIndex(): Promise<{ juz: number; ayahs: number; surahs: JuzSurah[] }[]> {
  const bundle = await juzBundle();
  return Array.from({ length: TOTAL_JUZ }, (_, index) => {
    const juz = index + 1;
    const entry = bundle[String(juz)];
    return { juz, ayahs: entry.ayahs.length, surahs: entry.surahs };
  });
}

export const TAFSIR_ATTRIBUTION =
  "التفسير الميسر — إصدار مجمع الملك فهد لطباعة المصحف الشريف، عن طريق api.alquran.cloud. النص القرآني بالرسم العثماني من نفس ملفات المصحف في المشروع.";

export type JuzPageMeta = { title: string; description: string };

export function juzMetadata(juz: number, content: JuzContent): JuzPageMeta {
  const names = content.surahs.map((surah) => surah.name).join(" و");
  return {
    title: `تفسير الجزء ${juzOrdinal(juz)} — ${names}`,
    description: `تفسير الجزء ${juzOrdinal(juz)} من القرآن الكريم آية بآية: ${toArabicDigits(content.ayahs.length)} آية من ${names}.`,
  };
}

/** The licensed English translation of the meanings, one entry per ayah. */
export type JuzAyahEnglish = { t: string; f?: string };

let surahNamesEnCache: Record<string, string> | null = null;

/** English (transliterated) surah names, one static table for the English pages. */
export async function readSurahNamesEn(): Promise<Record<string, string>> {
  if (!surahNamesEnCache) {
    const { default: bundle } = await import("../../../content/tafsir/surah-names-en.json");
    surahNamesEnCache = bundle as unknown as Record<string, string>;
  }
  return surahNamesEnCache;
}

const ENGLISH_ORDINALS = [
  "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th",
  "11th", "12th", "13th", "14th", "15th", "16th", "17th", "18th", "19th", "20th",
  "21st", "22nd", "23rd", "24th", "25th", "26th", "27th", "28th", "29th", "30th",
];

/** English ordinal for a juz number, for the English tree. */
export function juzOrdinalEn(juz: number): string {
  return ENGLISH_ORDINALS[juz - 1] ?? String(juz);
}


let englishCache: Record<string, JuzAyahEnglish> | null = null;

export async function readEnglishAyahs(): Promise<Record<string, JuzAyahEnglish>> {
  if (!englishCache) {
    const { default: bundle } = await import("../../../content/tafsir/rowwad-en.json");
    englishCache = bundle as unknown as Record<string, JuzAyahEnglish>;
  }
  return englishCache;
}

let temporaryCache: Record<string, string> | null = null;

/**
 * The temporary English rendering of the Arabic tafsir. It is written once and
 * committed, never produced at request time, so it can be reviewed and replaced
 * wholesale when the licensed English tafsir arrives. A passage with no entry
 * here is shown as unavailable instead of falling back to anything else.
 */
export async function readTemporaryTafsir(): Promise<Record<string, string>> {
  if (!temporaryCache) {
    const { default: bundle } = await import("../../../content/tafsir/tafsir-en-temporary.json");
    temporaryCache = bundle as unknown as Record<string, string>;
  }
  return temporaryCache;
}

export const TRANSLATION_ATTRIBUTION =
  "Translation of the meanings: Rowwad Translation Center, published by the Noble Quran Encyclopedia (quranenc.com), reproduced unchanged.";

export const TEMPORARY_TAFSIR_LABEL = "Temporary machine translation";

export const TEMPORARY_TAFSIR_NOTICE =
  "The English text under each ayah is a temporary machine translation of the Arabic tafsir, provided so that English readers are not left without it. The Arabic tafsir is the reference; where a passage is not yet translated it is marked as unavailable rather than guessed.";

export const ARABIC_REFERENCE_NOTE =
  "The authoritative text of this tafsir is the Arabic page.";

export const ARABIC_REFERENCE_LINK = "Read the Arabic tafsir";
