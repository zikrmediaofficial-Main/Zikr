/**
 * How a number is written, by locale.
 *
 * The rule was already in the codebase twice and stated once: seerahNumber returns Arabic-Indic digits for
 * Arabic and Latin for English, and the profile page does the same with toLocaleString("ar-EG"). The rule
 * is right and it was not shared, so the القصص pages shipped Latin counts beside Arabic-Indic ayah numbers
 * in the same sentence, and the quran ayah page printed «الآية 12» in the Arabic tree.
 *
 * It lives here now so the next page has somewhere to reach for rather than a decision to make. The locale
 * decides, not the page: Arabic-Indic in the Arabic tree, Latin in English, and no third convention.
 */
import { toArabicIndic } from "@/features/videos/services/arabic-numerals";

export function localizeNumber(value: number | string, locale: string): string {
  return locale === "en" ? String(value) : toArabicIndic(value);
}
