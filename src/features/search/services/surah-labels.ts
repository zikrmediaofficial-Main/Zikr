import { surahs as fallbackSurahs } from "@/features/quran/data/fallback";

import type { PublicSearchResult } from "@/features/search/public-search-results";

export const surahNameAr = (surahNumber: number): string =>
  fallbackSurahs.find((row) => row.id === surahNumber)?.nameAr ?? "";

/**
 * The indexed RPC returns a surah row whose title is the surah's opening verse
 * text (basmala included) and whose badge says «آية». Read as a result it looks
 * like a duplicate verse with the wrong text, so it is rendered as what it is:
 * a link into the surah, named, with its ayah count.
 */
export function normalizeSurahRows(results: PublicSearchResult[]): PublicSearchResult[] {
  return results.map((result) => {
    if (result.type !== "surah") return result;
    const match = /^\/quran\/(\d{1,3})/.exec(result.href);
    const surah = match ? fallbackSurahs.find((row) => row.id === Number(match[1])) : undefined;
    if (!surah) return result;
    return {
      ...result,
      labelAr: "سورة",
      title: `سورة ${surah.nameAr}`,
      subtitle: `${surah.ayahCount} آية — ${surah.revelationPlace === "medinan" ? "مدنية" : "مكية"}`,
    };
  });
}

