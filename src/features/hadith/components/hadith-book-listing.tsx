import { t } from "@/lib/i18n/messages";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { notFound } from 'next/navigation';
import { getHadithBook } from '@/features/hadith/services/hadith';
import { hadithBookFacts } from '@/features/hadith/services/hadith-book-facts';
import { resolveHadithDisplay } from '@/features/hadith/types/hadith';

import { getRequestLocale } from '@/lib/i18n/server';
import { DetailCard, DetailShell } from '@/features/sections/components/detail-shell';
import { HadithSourceNote } from "@/features/hadith/components/hadith-source-note";

/**
 * One page of one collection, shared by the two routes that serve it.
 *
 * This used to be the page component itself, and it read `searchParams` for `page`. Reading a query
 * string is what made the route dynamic, and a dynamic route on the Workers Free plan is a route
 * that can be killed: measured 2026-12-31, /hadith/bukhari answered 200 at 390-961 ms of Worker time
 * per request while /hadith/bukhari/1, which the build prerenders, was answered from a file.
 *
 * So pagination moved out of the query and into the path: page one is `/hadith/<book>` and every
 * other page is `/hadith/<book>/page/<n>`. Page one now reads no request-scoped value at all, which
 * is what lets the build prerender it (see the route), and the later pages stay dynamic on purpose -
 * they are the tail, not the entrance.
 *
 * `bookPageHref` is here rather than in each route so the two can never disagree about which URL is
 * page one: the canonical page for a collection is the bare path, not `/page/1`.
 */
export function bookPageHref(slug: string, page: number): string {
  return page <= 1 ? `/hadith/${slug}` : `/hadith/${slug}/page/${page}`;
}

export async function HadithBookListing({ slug, page }: { slug: string; page: number }) {

  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const result = await getHadithBook(slug, page, 20, locale);

  if (!result || result.data.length === 0) {
    return notFound();
  }

  const totalPages = result.pagination?.totalPages ?? 1;
  // A snapshot is a fraction of the book, so it does not get to state the book's total. The
  // reader saw «١٨٠ حديث» on a collection of 5,272 for exactly this reason.
  const facts = hadithBookFacts({
    total: result.total,
    totalPages,
    page,
    isEnglish,
    fromSnapshot: result.fromSnapshot === true,
    snapshotNote: t(locale, "hadith.page.snapshot-note"),
    hadithLabel: t(locale, "hadith.page.hadith"),
  });

  return (
    <DetailShell
      groupId="remember"
      isEnglish={isEnglish}
      sectionHref="/hadith"
      sectionLabel={t(locale, "hadith.page.hadith-3")}
      title={result.name}
      facts={facts}
    >
      {result.coverageNote ? (
        <p
          dir={isEnglish ? "ltr" : "rtl"}
          className="rounded-2xl border border-brand-gold/40 bg-brand-gold/10 px-4 py-3 text-sm leading-7 text-brand-emeraldDeep"
        >
          {isEnglish
            ? "This collection is only partly available in our open source, so the list below does not cover all of it yet."
            : result.coverageNote}
        </p>
      ) : null}
      <div dir={isEnglish ? "ltr" : "rtl"} className="space-y-4">
        {result.data.map((h) => {
          const display = resolveHadithDisplay(h, locale);
          return (
            <Link key={h.number} href={`/hadith/${slug}/${h.number}`} className="block group">
              <DetailCard className="space-y-3 transition group-hover:border-brand-gold/50 group-hover:bg-white">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-brand-gold/30 bg-brand-gold/10 px-3 py-1 text-xs font-semibold text-[#8a6828]">
                      {isEnglish ? `Hadith ${h.number}` : `حديث رقم ${h.number}`}
                    </span>
                    {h.degreeBadge ? (
                      <span
                        className={
                          h.degreeBadge === "weak"
                            ? "rounded-full border border-[#a8442a]/40 bg-[#a8442a]/10 px-2 py-1 text-[11px] font-semibold text-[#8f3a24]"
                            : "rounded-full border border-[#8a6828]/40 bg-[#8a6828]/10 px-2 py-1 text-[11px] font-semibold text-[#7a5c22]"
                        }
                      >
                        {h.degreeBadge === "weak"
                          ? (t(locale, "hadith.page.weak"))
                          : (t(locale, "hadith.page.disputed-degree"))}
                      </span>
                    ) : null}
                  </span>
                  <span aria-hidden="true" className="text-brand-gold/60 transition group-hover:text-brand-gold">
                    ‹
                  </span>
                </div>
                <p
                  className="line-clamp-3 text-lg leading-8 text-brand-emeraldDeep/90"
                  dir={display.contentLocale === "en" ? "ltr" : "rtl"}
                  style={
                    display.contentLocale === "en"
                      ? undefined
                      : { fontFamily: "var(--font-amiri), var(--font-noto-arabic)" }
                  }
                >
                  {display.text}
                </p>
                {display.usedArabicFallback ? (
                  <p role="note" className="text-xs leading-5 text-[#8a6828]">
                    English translation unavailable — showing the original Arabic text.
                  </p>
                ) : null}
              </DetailCard>
            </Link>
          );
        })}

        {totalPages > 1 ? (
          <nav
            className="flex items-center justify-center gap-3 pt-4"
            aria-label={t(locale, "hadith.page.pagination")}
          >
            {page > 1 ? (
              <Link
                href={bookPageHref(slug, page - 1)}
                className="rounded-full border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-[#8a6828] hover:bg-brand-gold/10"
              >
                {t(locale, "hadith.page.previous")}
              </Link>
            ) : (
              <span className="rounded-full border border-brand-gold/15 px-4 py-2 text-sm text-brand-emeraldDeep/30">
                {t(locale, "hadith.page.previous")}
              </span>
            )}
            <span className="text-sm text-brand-emeraldDeep/60">
              {isEnglish ? `Page ${page} of ${totalPages}` : `صفحة ${page} من ${totalPages}`}
            </span>
            {page < totalPages ? (
              <Link
                href={bookPageHref(slug, page + 1)}
                className="rounded-full border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-[#8a6828] hover:bg-brand-gold/10"
              >
                {t(locale, "hadith.page.next")}
              </Link>
            ) : (
              <span className="rounded-full border border-brand-gold/15 px-4 py-2 text-sm text-brand-emeraldDeep/30">
                {t(locale, "hadith.page.next")}
              </span>
            )}
          </nav>
        ) : null}
      </div>
        <HadithSourceNote locale={locale} source={result?.source} />
    </DetailShell>
  );
}
