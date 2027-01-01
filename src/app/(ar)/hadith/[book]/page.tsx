import { getHadithBook, getHadithBooks } from '@/features/hadith/services/hadith';
import { pageMetadata } from '@/lib/site';
import type { Metadata } from 'next';
import { getRequestLocale } from '@/lib/i18n/server';
import { HadithBookListing } from '@/features/hadith/components/hadith-book-listing';

interface BookPageProps {
  params: Promise<{ book: string }>;
}

export async function generateMetadata({ params }: BookPageProps): Promise<Metadata> {
  const { book: slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const result = await getHadithBook(slug, 1, 1, locale).catch(() => null);
  const name = result?.name ?? 'كتاب الحديث';
  return pageMetadata({
    title: name,
    description: isEnglish ? `Browse ${name} with Hadith numbers and English translations where available.` : `تصفح أحاديث ${name} كاملة مع أرقام الأحاديث والنصوص العربية.`,
    path: `/hadith/${slug}`,
  });
}

/**
 * Page one of a collection, prerendered at build time.
 *
 * This route read `searchParams` for `page` until 2026-12-31, and reading a query string is what
 * made it dynamic: measured that day, /hadith/bukhari answered 200 at 390-960 ms of Worker time on
 * every request, while /hadith/bukhari/1 - which the build prerenders - was answered from a file.
 * On the Workers Free plan a render costs more CPU than the 10 ms ceiling allows, so a dynamic
 * public page is a page that can be killed under load.
 *
 * Pagination now lives in the path: page one here, every other page at
 * /hadith/<book>/page/<n> (see ../page/[page]/page.tsx). Nothing request-scoped is read, so this
 * route can be prerendered, and the prerendered HTML is served from the deployed asset set.
 *
 * The same failure rule as the other prerendered routes: if the read failed, prerender nothing and
 * let the route render on demand rather than baking an empty state into the asset layer. A book the
 * build did not know about is not a 404 - `dynamicParams` stays true, so a new collection renders on
 * its first request instead of disappearing until the next deploy.
 */
export async function generateStaticParams(): Promise<{ book: string }[]> {
  const books = await getHadithBooks('ar').catch(() => []);
  // A book with no slug has no address to prerender; the type is `string | undefined` on the row and
  // flatMap is what says so to the compiler rather than a cast that would hide it.
  return books.flatMap((book) => (book.slug ? [{ book: book.slug }] : []));
}

export default async function BookPage({ params }: BookPageProps) {
  const { book: slug } = await params;
  return <HadithBookListing slug={slug} page={1} />;
}
