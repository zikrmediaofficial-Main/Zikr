import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { notFound } from "next/navigation";
import { cache } from "react";

import {
  ContentReferences,
  getContentReferences,
} from "@/components/content/content-references";
import {
  getCompanionBySlug,
  getPublishedCompanions,
} from "@/features/companions/services/companions";
import { pageMetadata } from "@/lib/site";
import { DetailCard, DetailShell } from "@/features/sections/components/detail-shell";
import { getRequestLocale } from "@/lib/i18n/server";
import { englishNameFromSlug } from "@/lib/i18n/en-titles";
import { readFailureMark, skipPrerenderWhenReadFailed } from "@/lib/data/prerender-safety";


// Prerendered at build from the published companion list (generateStaticParams
// below); a slug that is not published yet still renders on demand.
export const dynamic = "force-static";

const loadCompanion = cache((slug: string) => getCompanionBySlug(slug));

async function generateStaticParamsUnsafe() {
  const companions = await getPublishedCompanions();
  return companions
    .filter((companion) => companion.slug)
    .map((companion) => ({ slug: companion.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const companion = await loadCompanion(slug);

  return pageMetadata({
    // An English address must not carry an Arabic title tag. The row names the companion in
    // both scripts, so the English page uses the English name; the biography itself is Arabic
    // and the page says so, which is why the description describes the page rather than
    // translating a sentence of it.
    title: isEnglish
      ? companion?.name_en || englishNameFromSlug(slug, "companions")
      : companion?.name_ar ?? "صحابي",
    description: isEnglish
      ? "A companion of the Prophet Muhammad ﷺ, from the ZIKR companions section. The biography is written in Arabic and is linked from this page."
      : companion?.bio_ar?.slice(0, 160) ??
        "سيرة صحابي ومواقف تعليمية من مكتبة ذِكر.",
    path: `/companions/${slug}`,
    noindex: !companion,
  });
}

export default async function CompanionDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const companion = await loadCompanion(slug);

  if (!companion) notFound();

  const references = getContentReferences(companion.metadata);

  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const facts = [
    companion.birth_place_ar ? `مكان الميلاد: ${companion.birth_place_ar}` : null,
    companion.death_year ? `سنة الوفاة: ${companion.death_year}` : null,
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <DetailShell
      sectionHref="/companions"
      sectionLabel="الصحابة"
      groupId="know"
      isEnglish={isEnglish}
      title={isEnglish ? companion.name_en ?? companion.name_ar : companion.name_ar}
      subtitle={isEnglish ? companion.name_ar : companion.title_ar ?? null}
      facts={facts}
    >
      <div className="space-y-8">
        <DetailCard className="space-y-6">

          {companion.bio_ar && (
            <section aria-labelledby="companion-bio">
              <h2 id="companion-bio" className="text-lg font-bold text-brand-gold">
                السيرة
              </h2>
              <p className="mt-2 leading-9 text-brand-emeraldDeep/85">
                {companion.bio_ar}
              </p>
            </section>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {companion.birth_place_ar && (
              <div className="rounded-lg border border-brand-gold/25 p-3">
                <p className="text-xs text-brand-emeraldDeep/55">مكان الميلاد</p>
                <p className="mt-1 text-sm">{companion.birth_place_ar}</p>
              </div>
            )}
            {companion.death_place_ar && (
              <div className="rounded-lg border border-brand-gold/25 p-3">
                <p className="text-xs text-brand-emeraldDeep/55">مكان الوفاة</p>
                <p className="mt-1 text-sm">{companion.death_place_ar}</p>
              </div>
            )}
            {companion.death_year && (
              <div className="rounded-lg border border-brand-gold/25 p-3">
                <p className="text-xs text-brand-emeraldDeep/55">سنة الوفاة</p>
                <p className="mt-1 text-sm">{companion.death_year}</p>
              </div>
            )}
          </div>
        </DetailCard>

        {companion.stories.length > 0 ? (
          <section className="space-y-5" aria-labelledby="companion-stories-title">
            <div>
              <h2
                id="companion-stories-title"
                className="text-2xl font-bold text-brand-gold"
              >
                مواقف وقصص منشورة
              </h2>
              <p className="mt-2 leading-8 text-brand-emeraldDeep/70">
                تُعرض المواقف بحسب المادة المنشورة في مكتبة ذِكر، مع توضيح المصدر
                والمنهجية عند توفر بيانات المراجعة.
              </p>
            </div>

            {companion.stories.map((story, index) => (
              <DetailCard key={story.id} className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-brand-gold/20 bg-brand-gold/10 text-xs font-bold text-brand-gold">
                    {index + 1}
                  </div>

                  <div>
                    <h3 className="text-xl font-bold text-brand-gold">
                      {story.title_ar}
                    </h3>
                    {story.story_type && (
                      <span className="mt-1 inline-block text-xs text-brand-gold/60">
                        {story.story_type}
                      </span>
                    )}
                  </div>
                </div>

                <p className="whitespace-pre-wrap pr-11 leading-9 text-brand-emeraldDeep/85">
                  {story.content_ar}
                </p>
              </DetailCard>
            ))}
          </section>
        ) : (
          <section className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-8 text-center">
            <h2 className="text-xl font-bold text-brand-gold">
              لا توجد مواقف منشورة إضافية حاليًا
            </h2>
            <p className="mt-3 leading-8 text-brand-emeraldDeep/70">
              تتوفر البيانات التعريفية فقط، ولن نعرض قصة مصطنعة أو غير موجودة في
              الكتالوج المنشور.
            </p>
          </section>
        )}

        <ContentReferences references={references} />

        <section className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-6 text-center">
          <p className="text-sm leading-8 text-brand-emeraldDeep/70">
            التلخيص التعليمي لا يغني عن الرجوع إلى كتب الحديث والسيرة المحققة عند
            دراسة التفاصيل أو نسبة الأقوال والروايات.
          </p>
          <Link
            href="/companions"
            className="mt-4 inline-flex text-sm font-medium text-brand-gold hover:text-brand-gold/80"
          >
            ← جميع الصحابة
          </Link>
        </section>
      </div>
    </DetailShell>
  );
}

/**
 * Pages whose published read failed are not prerendered.
 *
 * The build renders ~1,750 pages and each one reads published content. When that read fails, the
 * service falls back to repo data, and prerendering the page freezes that fallback into the static
 * output where no page check can tell it apart from the published record. On 2026-12-13 that
 * happened 384 times in one build. Returning no params instead makes the first request render the
 * page at the Worker, which reaches the database.
 */
export async function generateStaticParams() {
  const mark = readFailureMark();
  const params = await generateStaticParamsUnsafe();
  return skipPrerenderWhenReadFailed("/companions/[slug]", mark, params);
}
