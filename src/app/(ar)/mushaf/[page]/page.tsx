import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { MushafReader } from "@/features/quran/components/mushaf-reader";
import {
  MUSHAF_TOTAL_PAGES,
  isValidPage,
  readMushafIndex,
  readMushafPage,
  readMushafReciters,
  type MushafPage,
} from "@/lib/content/mushaf";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";

type PageProps = { params: Promise<{ page: string }> };

export const dynamicParams = false;
export const dynamic = "force-static";
export const revalidate = false;


export function generateStaticParams() {
  return Array.from({ length: MUSHAF_TOTAL_PAGES }, (_, index) => ({ page: String(index + 1) }));
}

const englishSurahName = (slug: string) =>
  slug
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join("-");

function describe(data: MushafPage, isEnglish: boolean, slugs: Map<number, string>): string {
  if (isEnglish) {
    const names = data.surahs.map((surah) => englishSurahName(slugs.get(surah.id) ?? surah.name));
    return names.length > 0 ? `Surah ${names.join(" and ")}` : `Page ${data.page}`;
  }
  const names = data.surahs.map((surah) => `سورة ${surah.name}`).join(" و");
  return names || `صفحة ${data.page}`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const [{ page }, locale] = await Promise.all([params, getRequestLocale()]);
  const isEnglish = locale === "en";
  const number = Number(page);
  if (!isValidPage(number)) {
    return pageMetadata({
      title: isEnglish ? "The Holy Mushaf" : "المصحف الشريف",
      description: isEnglish
        ? "The complete Holy Mushaf in Uthmani script across 604 pages."
        : "المصحف الشريف كاملًا بالرسم العثماني على 604 صفحة.",
      path: "/mushaf",
    });
  }
  const [data, index] = await Promise.all([readMushafPage(number), readMushafIndex()]);
  const slugs = new Map(index.surahs.map((row) => [row.id, row.slug]));
  const label = describe(data, isEnglish, slugs);
  return pageMetadata({
    title: isEnglish
      ? `${label} · Page ${number} of the Mushaf`
      : `${label} · صفحة ${number} من المصحف`,
    description: isEnglish
      ? `Page ${number} of the Holy Mushaf (${label}) in Uthmani script, juz ${data.juz ?? "—"}.`
      : `صفحة ${number} من المصحف الشريف (${label}) بالرسم العثماني، جزء ${data.juz ?? "—"}.`,
    path: `/mushaf/${number}`,
  });
}

export default async function MushafPageRoute({ params }: PageProps) {
  const { page } = await params;
  const number = Number(page);
  if (!isValidPage(number)) notFound();

  const [data, prev, next, reciters, index] = await Promise.all([
    readMushafPage(number),
    number > 1 ? readMushafPage(number - 1) : Promise.resolve(null),
    number < MUSHAF_TOTAL_PAGES ? readMushafPage(number + 1) : Promise.resolve(null),
    readMushafReciters(),
    readMushafIndex(),
  ]);

  return (
    <main dir="rtl" className="min-h-screen pb-16">
      <MushafReader
        initialPage={data}
        prevPage={prev}
        nextPage={next}
        totalPages={MUSHAF_TOTAL_PAGES}
        reciters={reciters}
        surahsIndex={index.surahs.map((row) => ({
          id: row.id,
          name: row.name,
          ayahs: row.ayahs,
          slug: row.slug,
        }))}
      />
    </main>
  );
}
