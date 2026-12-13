import { ARABIC_MARKS } from "@/lib/search/arabic-marks";
/**
 * Normalizes Arabic search input so diacritics, tatweel, and common alef
 * variants do not prevent a child from finding a game by its displayed name.
 */
export function normalizeKidsGameSearch(value: string): string {
  return value
    .normalize("NFKC")
    .replace(ARABIC_MARKS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
