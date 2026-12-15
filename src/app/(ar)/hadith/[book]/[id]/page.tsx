import { t } from "@/lib/i18n/messages";
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BookmarkButton } from '@/features/quran/components/bookmark-button';
import { DetailCard, DetailShell } from '@/features/sections/components/detail-shell';
import { getHadithByNumber } from '@/features/hadith/services/hadith';
import { resolveHadithDisplay } from '@/features/hadith/types/hadith';
import { ShareButton } from '@/components/ui/share-button';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { pageMetadata, siteConfig } from '@/lib/site';
import { getHadithBook } from '@/features/hadith/services/hadith';
import { getRequestLocale } from '@/lib/i18n/server';
import { parsePositiveIntegerRouteSegment } from '@/lib/route-params';
import { HadithSourceNote } from "@/features/hadith/components/hadith-source-note";

// A number the corpus does not hold must answer 404. Without a revalidate this route is
// rendered dynamically and the response has already started streaming by the time notFound()
// runs, so the reader got a 200 with the site's chrome and no hadith on it - the same failure as
// a page that says nothing. The Quran's ayah route answers 404 for the same check and carries
// this config; this is the same page shape, so it takes the same one.
export const revalidate = 3600;

interface HadithDetailPageProps {
  params: Promise<{ book: string; id: string }>;
}

export async function generateMetadata({ params }: HadithDetailPageProps): Promise<Metadata> {
  const { book: bookSlug, id } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  // Each hadith is its own indexable page. It stopped being a near-duplicate record
  // page when it gained the full text, the collection it belongs to, the verses it is
  // about, so the reason for noindex no longer holds.
  const num = parsePositiveIntegerRouteSegment(id);
  const record = num === null ? null : await getHadithByNumber(bookSlug, num, locale).catch(() => null);
  const text = record ? resolveHadithDisplay(record, locale).text.replace(/\s+/g, ' ').trim() : '';

  return pageMetadata({
    title: isEnglish ? `Hadith ${id}` : `حديث رقم ${id}`,
    description: text.slice(0, 155) || (t(locale, "hadith.page.read-the-prophetic-hadith-within-its-colle")),
    path: `/hadith/${bookSlug}/${id}`,
    noindex: false,
  });
}

export default async function HadithDetail({ params }: HadithDetailPageProps) {
  const { book: bookSlug, id: hadithNumber } = await params;
  const num = parsePositiveIntegerRouteSegment(hadithNumber);
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";

  if (num === null) return notFound();

  const [h, book] = await Promise.all([
    getHadithByNumber(bookSlug, num, locale),
    getHadithBook(bookSlug, 1, 1, locale).catch(() => null)
  ]);

  if (!h) return notFound();
  const display = resolveHadithDisplay(h, locale);
  // The degree and its grader travel together in the source string. A row whose degree was
  // never recorded shows that plainly instead of leaving the reader to assume authenticity.
  const grade = isEnglish ? (h.gradeEn ?? h.gradeAr) : h.gradeAr;
  const bookName = book?.name ?? bookSlug;
  const total = book?.total ?? 0;

  const title = isEnglish ? `Hadith ${h.number}` : `حديث رقم ${h.number}`;

  return (
    <DetailShell
      isEnglish={isEnglish}
      groupId="remember"
      sectionHref="/hadith"
      sectionLabel={t(locale, "hadith.page.hadith-4")}
      title={title}
      subtitle={bookName !== bookSlug ? bookName : null}
      facts={
        h.degreeBadge
          ? [h.degreeBadge === "weak" ? (t(locale, "hadith.page.weak")) : (t(locale, "hadith.page.disputed-degree"))]
          : []
      }
    >
      <div dir={isEnglish ? "ltr" : "rtl"} className="space-y-6">
        <DetailCard className="space-y-6 bg-[#fdfaf3]">
          <p
            className="text-2xl leading-[2.3] text-brand-emeraldDeep sm:text-3xl"
            dir={display.contentLocale === "en" ? "ltr" : "rtl"}
            style={display.contentLocale === "en" ? undefined : { fontFamily: "var(--font-amiri), var(--font-noto-arabic)" }}
          >
            {display.text}
          </p>
          {grade ? (
            <p role="note" className="text-sm leading-6 text-[#8a6828]">
              {isEnglish ? `Degree and grader: ${grade}` : `الدرجة والمخرّج: ${grade}`}
            </p>
          ) : (
            <p role="note" className="text-sm leading-6 text-[#8a6828]">
              {t(locale, "hadith.page.the-degree-of-this-hadith-is-not-recorded")}
            </p>
          )}
          {display.usedArabicFallback && (
            <p role="note" className="text-sm leading-6 text-[#8a6828]">
              English translation unavailable. Showing the original Arabic text.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-gold/20 pt-5">
            <div className="flex gap-4">
              <BookmarkButton keyRef={`hadith:${bookSlug}:${h.number}`} itemType="hadith" />
              <ShareButton
                title={title}
                text={display.text}
                label={t(locale, "hadith.page.share")}
                sharedLabel={t(locale, "hadith.page.share-sheet-opened")}
                copiedLabel={t(locale, "hadith.page.hadith-text-and-link-copied")}
                errorLabel={t(locale, "hadith.page.could-not-share-or-copy-the-link")}
              />
            </div>
            <Link href={`/hadith/${bookSlug}`} className="text-sm font-semibold text-[#8a6828] hover:underline">
              {t(locale, "hadith.page.back-to-collection")}
            </Link>
          </div>
        </DetailCard>

      <div className='flex items-center justify-between gap-3 pt-4'>
        {num > 1 ? (
          <Link href={`/hadith/${bookSlug}/${num - 1}`} className='text-sm font-semibold text-[#8a6828] hover:underline'>
            {t(locale, "hadith.page.previous-hadith")}
          </Link>
        ) : <span />}
        {total === 0 || num < total ? (
          <Link href={`/hadith/${bookSlug}/${num + 1}`} className='text-sm font-semibold text-[#8a6828] hover:underline'>
            {t(locale, "hadith.page.next-hadith")}
          </Link>
        ) : <span />}
      </div>


      <script
        type='application/ld+json'
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Quotation',
            text: display.text,
            inLanguage: display.contentLocale,
            isPartOf: {
              '@type': 'Book',
              name: bookName,
              url: `${siteConfig.url}/hadith/${bookSlug}`,
            },
            url: `${siteConfig.url}/hadith/${bookSlug}/${num}`,
            publisher: { '@type': 'Organization', name: siteConfig.name },
          }),
        }}
      />
      </div>
          <HadithSourceNote locale={locale} />
    </DetailShell>
  );
}