import { notFound, permanentRedirect } from "next/navigation";

import { readMushafIndex } from "@/lib/content/mushaf";
import { getRequestLocale } from "@/lib/i18n/server";

/**
 * The surah reader is retired: reading, recitation, tafsir, wird, favourites and
 * offline saving all live on the Mushaf page now. Every old /quran/{surah} link
 * (sitemap, search results, wird, continue-reading) lands on the Mushaf page that
 * starts that surah, with a permanent redirect so crawlers move with it.
 */
export default async function QuranSurahRedirect({
  params,
}: {
  params: Promise<{ surah: string }>;
}) {
  const [{ surah }, locale] = await Promise.all([params, getRequestLocale()]);
  const index = await readMushafIndex();
  const row = index.surahs.find(
    (item) => String(item.id) === surah || item.slug === surah,
  );
  if (!row?.page) notFound();
  // The English tree renders this same page, so the redirect has to keep the
  // reader in the language they were browsing.
  const prefix = locale === "en" ? "/en" : "";
  permanentRedirect(`${prefix}/mushaf/${row.page}`);
}
