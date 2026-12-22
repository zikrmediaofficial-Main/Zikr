import { t } from "@/lib/i18n/messages";
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BookmarkButton } from '@/features/quran/components/bookmark-button';
import { DetailCard, DetailShell } from '@/features/sections/components/detail-shell';
import { getHadithByNumber, getHadithPrerenderTargets } from '@/features/hadith/services/hadith';
import { numberingLabel, numberingNote } from '@/features/hadith/constants/numbering';
import { hadithNumberSegment } from '@/lib/hadith-number';
import { resolveHadithDisplay } from '@/features/hadith/types/hadith';
import { ShareButton } from '@/components/ui/share-button';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { pageMetadata, siteConfig } from '@/lib/site';
import { getHadithBook } from '@/features/hadith/services/hadith';
import { getRequestLocale } from '@/lib/i18n/server';
import { HadithSourceNote } from "@/features/hadith/components/hadith-source-note";
import { readFailureMark, skipPrerenderWhenReadFailed } from "@/lib/data/prerender-safety";

// A number the corpus does not hold must answer 404, and the check has to happen in
// generateMetadata rather than in the page body.
//
// Why there: the hadith section carries a loading.tsx, so this page renders inside a Suspense
// boundary and the shell is flushed with a 200 before the page body resolves. A notFound() thrown
// from the body therefore arrives after the status is already sent, and the reader gets 200 with
// the site's chrome and no hadith on it - verified live on 2026-12-15 against
// /hadith/bukhari/999999, which answered 200 with 63,910 bytes and no hadith. Metadata is resolved
// before that first flush, so a notFound() from here sets the status properly and the loading
// skeleton stays.
//
// The obvious alternative, a time-based revalidate, is refused by this repository's own free-tier
// guard (no-time-based-revalidate): it turns the route into ISR, so every view becomes a Worker
// invocation at 12.58 ms p50 CPU against the 10 ms free ceiling. The route stays prerendered or
// dynamic on demand and the deploy and tags carry the change.

/**
 * The first thousand hadith pages are prerendered, so they are answered from the asset layer instead
 * of being rendered by the Worker on every cache miss.
 *
 * Measured on 2026-12-16: /library answers a cache-busted request with `x-nextjs-cache: HIT`, which
 * means the prerender cache served it; the hadith detail page had no such header, which means the
 * Worker rendered it. Both looked the same at the edge, because Cloudflare cached the Worker's answer.
 * Under crawl load every one of those cache misses is an invocation, which is the ceiling this is for.
 *
 * The same failure rule as the other prerendered routes: if the read failed, prerender nothing and let
 * the route render on demand rather than baking an empty state into the asset layer.
 */
async function generateStaticParamsUnsafe(): Promise<{ book: string; id: string }[]> {
  return getHadithPrerenderTargets();
}

export async function generateStaticParams() {
  const mark = readFailureMark();
  const params = await generateStaticParamsUnsafe();
  return skipPrerenderWhenReadFailed("/hadith/[book]/[id]", mark, params);
}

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
  // The segment is text, not a number: 2244 and 969b are both numbers a reader can be sent, and
  // most of Sahih Muslim's numbering carries a letter. A segment that is not a number at all is
  // not-found, which is a 404 rather than the 400 the integer parse produced.
  const number = hadithNumberSegment(id);
  const record = number === null ? null : await getHadithByNumber(bookSlug, number, locale).catch(() => null);
  // No hadith at this number: answer 404 before anything is flushed.
  if (!record) notFound();
  const text = resolveHadithDisplay(record, locale).text.replace(/\s+/g, ' ').trim();

  return pageMetadata({
    title: isEnglish ? `Hadith ${id}` : `حديث رقم ${id}`,
    description: text.slice(0, 155) || (t(locale, "hadith.page.read-the-prophetic-hadith-within-its-colle")),
    path: `/hadith/${bookSlug}/${id}`,
    noindex: false,
  });
}

export default async function HadithDetail({ params }: HadithDetailPageProps) {
  const { book: bookSlug, id: hadithNumber } = await params;
  const number = hadithNumberSegment(hadithNumber);
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";

  if (number === null) return notFound();
  const navNumber = Number.parseInt(number, 10);

  const [h, book] = await Promise.all([
    getHadithByNumber(bookSlug, number, locale),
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
          {/* Two numberings, one hadith. The page used to show a number with no scheme named, so a
              reader who checked it on sunnah.com landed on a different hadith: ours is the
              continuous enumeration of the edition the corpus came from, theirs is its own. The
              label names both, and the note under the body says they are the same hadith. */}
          <p role="note" className="text-sm font-semibold leading-6 text-[#8a6828]" dir={isEnglish ? "ltr" : "rtl"}>
            {numberingLabel(bookSlug, String(h.number), isEnglish ? "en" : "ar")}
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
          <p role="note" className="text-sm leading-6 text-[#8a6828]" dir={isEnglish ? "ltr" : "rtl"}>
            {numberingNote(isEnglish ? "en" : "ar")}
          </p>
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
        {/* Previous and next step through the collection's integers. A lettered number (969b,
            2243d) navigates from its integer part, which is the neighbour sunnah lists beside it;
            the letter itself has no arithmetic and pretending otherwise would invent a URL. */}
        {navNumber > 1 ? (
          <Link href={`/hadith/${bookSlug}/${navNumber - 1}`} className='text-sm font-semibold text-[#8a6828] hover:underline'>
            {t(locale, "hadith.page.previous-hadith")}
          </Link>
        ) : <span />}
        {total === 0 || navNumber < total ? (
          <Link href={`/hadith/${bookSlug}/${navNumber + 1}`} className='text-sm font-semibold text-[#8a6828] hover:underline'>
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
            url: `${siteConfig.url}/hadith/${bookSlug}/${number}`,
            publisher: { '@type': 'Organization', name: siteConfig.name },
          }),
        }}
      />
      </div>
          <HadithSourceNote locale={locale} source={book?.source} />
    </DetailShell>
  );
}