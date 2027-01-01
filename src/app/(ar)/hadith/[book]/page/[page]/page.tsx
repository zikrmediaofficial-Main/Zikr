// resource-gate: cache dynamic on purpose: this is the tail of a crawl, not an entrance, and prerendering every page of every collection would multiply the build. The numbers it spends are declared on the next line.
// resource-gate: cost requests=4 bytes=170000
import { notFound } from 'next/navigation';
import { getHadithBook } from '@/features/hadith/services/hadith';
import { pageMetadata } from '@/lib/site';
import type { Metadata } from 'next';
import { getRequestLocale } from '@/lib/i18n/server';
import { HadithBookListing } from '@/features/hadith/components/hadith-book-listing';

interface BookPageProps {
  params: Promise<{ book: string; page: string }>;
}

/** A page segment that is not a positive integer is not a page this route serves. */
function parsePage(segment: string): number | null {
  if (!/^[1-9][0-9]*$/.test(segment)) return null;
  const page = Number(segment);
  return Number.isSafeInteger(page) ? page : null;
}

export async function generateMetadata({ params }: BookPageProps): Promise<Metadata> {
  const { book: slug, page: segment } = await params;
  const page = parsePage(segment);
  if (page === null) {
    return pageMetadata({
      title: 'كتاب الحديث',
      description: 'تصفح كتب الحديث كاملة مع أرقام الأحاديث والنصوص العربية.',
      path: `/hadith/${slug}`,
    });
  }
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const result = await getHadithBook(slug, page, 1, locale).catch(() => null);
  const name = result?.name ?? 'كتاب الحديث';
  return pageMetadata({
    title: isEnglish ? `${name} - page ${page}` : `${name} - صفحة ${page}`,
    description: isEnglish ? `Browse ${name} with Hadith numbers and English translations where available.` : `تصفح أحاديث ${name} كاملة مع أرقام الأحاديث والنصوص العربية.`,
    // Page one is the canonical address for a collection; later pages are their own page of it.
    path: `/hadith/${slug}/page/${page}`,
  });
}

/**
 * Page two and later of a collection.
 *
 * These stay dynamic on purpose: they are the tail of a crawl, not the entrance, and prerendering
 * every page of every book would multiply the build. Page one is the route that had to stop
 * rendering, because it is the one a visitor and a crawler land on.
 *
 * A segment that is not a positive integer is a 404 rather than a parse to 1: /hadith/bukhari/page/0
 * and /hadith/bukhari/page/abc are not pages, and quietly serving page one from them would put the
 * same HTML at four addresses.
 */
export default async function BookPageN({ params }: BookPageProps) {
  const { book: slug, page: segment } = await params;
  const page = parsePage(segment);
  if (page === null) notFound();
  return <HadithBookListing slug={slug} page={page} />;
}
