import { DUA_CANONICAL_SLUG, getDuaGuide } from "@/features/dua/data/dua-guides";
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { cache } from 'react';
import { Container } from '@/components/ui/container';
import { getDuaBySlug, getPublishedDuaSlugs } from '@/features/dua/services/dua';
import type { Dua } from '@/features/dua/types/dua';
import { pageMetadata } from '@/lib/site';
import { getRequestLocale } from '@/lib/i18n/server';
import { RelatedContent } from "@/components/content/related-content";
import { DetailCard, DetailShell } from "@/features/sections/components/detail-shell";
import { readFailureMark, skipPrerenderWhenReadFailed } from '@/lib/data/prerender-safety';

// Not force-dynamic. It was declared dynamic rather than made dynamic by what it does, and the
// declaration cost every visitor a fresh render. What it does read - published rows, the feed - is
// read at build, so the page is prerendered and a visitor costs no database work at all; when the
// database is unreachable it keeps serving its baked copy instead of failing.

// No timer: this route is force-dynamic, so a revalidate value here never takes effect
// and only reads as if it did. Behaviour is unchanged by its removal.

const MIN_PUBLIC_DUA_CHARS = 10;

const loadDua = cache(
  (slug: string, locale: "ar" | "en") => getDuaBySlug(slug, locale),
);

function hasPublicDuaContent(dua: Dua | null): dua is Dua {
  const contentLocale = dua?.contentLocale ?? "ar";
  const title = contentLocale === "en" ? dua?.titleEn : dua?.titleAr;
  const text = contentLocale === "en" ? dua?.textEn : dua?.textAr;
  return Boolean(title?.trim() && text?.trim() && text.trim().length >= MIN_PUBLIC_DUA_CHARS);
}

// The slugs that exist, so this route is prerendered for them and an unknown one takes Next's own
// 404 path. Without params the route is purely dynamic, and a dynamic route inside a segment with a
// loading.tsx flushes a 200 shell before generateMetadata resolves - measured on 20 December, a dua
// that does not exist answered 200. Verify a 404 by fetching the URL; the throw proves nothing.
// Prerendered, not rendered per request - and this line is what makes that true.
//
// generateStaticParams alone was not enough: the page's own data read is a no-store fetch, and Next
// abandons static generation for a route whose render performs one, discarding the params with the
// route. The build printed ƒ for this route and said why in its own words ("couldn't be rendered
// statically because it used no-store fetch"). A dynamic route inside a segment with loading.tsx
// flushes the 200 shell before generateMetadata resolves, which is why an unknown slug answered 200
// with the throw already in place.
//
// force-static is the pattern the companion and hadith detail routes already use, and it is what
// turns the no-store read into a build-time read. dynamicParams stays at its default, so a slug
// published after the build still renders on demand - and its metadata throw lands before the
// response starts, so it answers 404 rather than 200.
export const dynamic = "force-static";

export async function generateStaticParams() {
  const mark = readFailureMark();
  const params = await getPublishedDuaSlugs();
  return skipPrerenderWhenReadFailed("/dua/[slug]", mark, params);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const dua = await loadDua(slug, locale);
  // A dua that is missing or not public must answer 404, not 200 with an inline card and a
  // noindex hint. Measured on 20 December: /dua/<unknown> answered 200, and so did /videos/<unknown>
  // before it was fixed the same way. A 200 tells a crawler and every link checker that the URL is
  // real, and noindex is a request, not a status.
  if (!hasPublicDuaContent(dua)) notFound();
  const isEnglish = (dua?.contentLocale ?? locale) === "en";

  return pageMetadata({
    title: isEnglish ? (dua?.titleEn ?? 'Dua not found') : (dua?.titleAr ?? 'الدعاء غير موجود'),
    description: isEnglish ? dua?.textEn?.trim().slice(0, 160) || 'A supplication in ZIKR.' : dua?.textAr?.trim().slice(0, 160) || 'دعاء مأثور في منصة ذِكرٌ.',
    path: `/dua/${slug}`,
    noindex: !hasPublicDuaContent(dua),
    canonicalPath: DUA_CANONICAL_SLUG[slug] ? `/dua/${DUA_CANONICAL_SLUG[slug]}` : undefined,
  });
}

export default async function DuaDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const dua = await loadDua(slug, locale);
  const guide = getDuaGuide(slug);

  if (!hasPublicDuaContent(dua)) {
    notFound();
  }
  const isEnglish = (dua.contentLocale ?? locale) === "en";
  const title = isEnglish ? dua.titleEn : dua.titleAr;
  const body = isEnglish ? dua.textEn : dua.textAr;

  const occasion = isEnglish ? dua.occasionEn : dua.occasionAr;
  const source = isEnglish ? dua.sourceEn : dua.sourceAr;
  const benefits = isEnglish ? dua.benefitsEn : dua.benefitsAr;
  const isComposition = dua.isComposition === true;

  const facts = [
    isEnglish ? "Supplication" : "دعاء مأثور",
    ...(occasion ? [occasion] : []),
    ...(source ? [isEnglish ? "With source" : "بمصدره"] : []),
  ];

  return (
    <DetailShell
      groupId="remember"
      isEnglish={isEnglish}
      sectionHref="/dua"
      sectionLabel={isEnglish ? "Duas" : "الأدعية"}
      title={title ?? ""}
      facts={facts}
    >
      <div dir={locale === "en" ? "ltr" : "rtl"} className="space-y-8">
        {locale === "en" && dua.contentLocale === "ar" && (
          <aside
            className="rounded-2xl border border-brand-gold/30 bg-brand-gold/10 p-4 text-sm leading-7 text-brand-emeraldDeep/80"
            role="status"
            dir="ltr"
          >
            The English translation is not available yet. The original Arabic supplication is shown below.
          </aside>
        )}

        <DetailCard className="relative overflow-hidden bg-[#fdfaf3]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-l from-transparent via-brand-gold/50 to-transparent"
          />
          <p
            className={`text-center text-2xl leading-[2.4] text-brand-emeraldDeep sm:text-[1.75rem] ${
              isEnglish ? "" : "font-arabic"
            }`}
            dir={isEnglish ? "ltr" : "rtl"}
            style={isEnglish ? undefined : { fontFamily: "var(--font-amiri), var(--font-noto-arabic)" }}
          >
            {body}
          </p>
        </DetailCard>

        {isComposition ? (
          <aside
            className="rounded-2xl border-2 border-amber-600/50 bg-amber-50 p-4 text-sm leading-7 text-[#6b3f00]"
            role="note"
            dir={isEnglish ? "ltr" : "rtl"}
          >
            <strong className="block text-base font-bold">
              {isEnglish
                ? "Composed wording, not a transmitted supplication"
                : "صياغة تحريرية، وليست دعاءً مأثورًا"}
            </strong>
            {isEnglish
              ? "The ZIKR team wrote this wording. It is not reported from the Prophet ﷺ and it has no chain of transmission."
              : "هذا النص من صياغة فريق ذِكر، وليس مرويًا عن النبي ﷺ ولا له إسناد."}
          </aside>
        ) : null}

        <section className="space-y-4">
          {occasion ? (
            <DetailCard className="space-y-2">
              <h2 className="text-lg font-bold text-[#8a6828]">{isEnglish ? "Occasion" : "المناسبة"}</h2>
              <p className="leading-8 text-brand-emeraldDeep/85">{occasion}</p>
            </DetailCard>
          ) : null}
          <DetailCard className="space-y-2">
            <h2 className="text-lg font-bold text-[#8a6828]">{isEnglish ? "Source" : "المصدر"}</h2>
            {source ? (
              <p className="leading-8 text-brand-emeraldDeep/85">
                {dua.sourceUrl ? (
                  <a
                    href={dua.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#8a6828] underline decoration-brand-gold/40 underline-offset-4"
                  >
                    {source}
                  </a>
                ) : (
                  source
                )}
              </p>
            ) : (
              <p className="leading-8 text-brand-emeraldDeep/70">
                {isEnglish
                  ? "No source is recorded for this supplication."
                  : "لم يُسجَّل لهذا الدعاء مصدر بعد."}
              </p>
            )}
          </DetailCard>
          {benefits ? (
            <DetailCard className="space-y-2">
              <h2 className="text-lg font-bold text-[#8a6828]">{isEnglish ? "Benefits" : "الفوائد"}</h2>
              <p className="leading-8 text-brand-emeraldDeep/85">{benefits}</p>
            </DetailCard>
          ) : null}
        </section>

        {!isEnglish && guide && (
          <section className="space-y-4">
            <DetailCard className="space-y-3">
              <h2 className="text-xl font-bold text-[#8a6828]">شرح الدعاء ومعناه</h2>
              <p className="leading-8 text-brand-emeraldDeep/85">{guide.meaning}</p>
            </DetailCard>
            <DetailCard className="space-y-3">
              <h2 className="text-xl font-bold text-[#8a6828]">سياق الدعاء</h2>
              <p className="leading-8 text-brand-emeraldDeep/85">{guide.context}</p>
            </DetailCard>
            <DetailCard className="space-y-3">
              <h2 className="text-xl font-bold text-[#8a6828]">كيف تطبّقه في حياتك</h2>
              <p className="leading-8 text-brand-emeraldDeep/85">{guide.practice}</p>
            </DetailCard>
          </section>
        )}

        <DetailCard className="space-y-4 border-brand-gold/40 bg-brand-gold/10">
          <h2 className="text-xl font-bold text-[#8a6828]">{isEnglish ? "Virtue of supplication" : "فضل الدعاء"}</h2>
          {/* A hadith is Arabic by nature, so the English page shows it in Arabic under the
              English heading rather than a note about where our translation lives. */}
          <p
            className="text-center text-lg leading-loose text-brand-emeraldDeep"
            style={{ fontFamily: "var(--font-amiri), var(--font-noto-arabic)" }}
            dir="rtl"
          >
            قال رسول الله ﷺ: «الدعاء هو العبادة».
          </p>
          <p className="text-center text-xs text-brand-emeraldDeep/60">
            <a
              href="https://sunnah.com/tirmidhi:3372"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-brand-gold/40 underline-offset-4"
            >
              {isEnglish ? "Jami` at-Tirmidhi 3372" : "جامع الترمذي ٣٣٧٢"}
            </a>
          </p>
          {isEnglish ? (
            <p className="text-center text-xs text-brand-emeraldDeep/60">Narrated in the Sunnah; the Arabic text is shown as narrated.</p>
          ) : null}
          <p className="text-center">
            <Link
              href="/dua"
              className="inline-flex rounded-full border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-[#8a6828] hover:bg-brand-gold/10"
            >
              {isEnglish ? "Back to Duas" : "العودة إلى الأدعية"}
            </Link>
          </p>
        </DetailCard>

        <RelatedContent type="dua" slug={slug} isEnglish={isEnglish} tone="light" />
      </div>
    </DetailShell>
  );
}
