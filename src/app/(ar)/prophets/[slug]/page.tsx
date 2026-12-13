import { t } from "@/lib/i18n/messages";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { DetailCard, DetailShell } from "@/features/sections/components/detail-shell";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";

import {
  ContentReferences,
  getContentReferences,
} from "@/components/content/content-references";
import {
  getProphetBySlug,
  getProphets,
} from "@/features/prophets/services/prophets";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import { readFailureMark, skipPrerenderWhenReadFailed } from "@/lib/data/prerender-safety";


export const revalidate = 3600;

const LEGACY_PROPHET_SLUG_REDIRECTS: Record<string, string> = {
  "dhul-kifl": "dhulkifl",
  zakariyya: "zakariya",
};

const SECTION_TYPE_LABELS: Record<string, string> = {
  story: "القصة",
  stories: "القصة",
  miracles: "المعجزة",
  biography: "السيرة",
  miracle: "المعجزة",
  lesson: "الدروس والعبر",
  teachings: "الدروس والعبر",
  context: "السياق",
  legacy: "ملاحظات ومراجع",
};

async function generateStaticParamsUnsafe() {
  const prophets = await getProphets();
  return prophets
    .filter((prophet) => prophet.slug)
    .map((prophet) => ({ slug: prophet.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const canonicalSlug = LEGACY_PROPHET_SLUG_REDIRECTS[slug];

  if (canonicalSlug) {
    return pageMetadata({
      title: t(isEnglish ? "en" : "ar", "prophets.page.prophet-stories"),
      description: t(isEnglish ? "en" : "ar", "prophets.page.redirecting-to-the-canonical-prophet-story"),
      path: `/prophets/${canonicalSlug}`,
      noindex: true,
    });
  }

  const prophet = await getProphetBySlug(slug);

  return pageMetadata({
    title: prophet
      ? isEnglish
        ? `${prophet.nameEn} — Prophet story`
        : `قصة ${prophet.nameAr}`
      : (t(isEnglish ? "en" : "ar", "prophets.page.prophet-story")),
    description:
      (isEnglish ? prophet?.bioEn : prophet?.bioAr)?.slice(0, 160) ??
      (t(isEnglish ? "en" : "ar", "prophets.page.organized-educational-content-about-prophe")),
    path: `/prophets/${slug}`,
    noindex: !prophet,
  });
}

export default async function ProphetDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const canonicalSlug = LEGACY_PROPHET_SLUG_REDIRECTS[slug];

  if (canonicalSlug) {
    redirect(`/prophets/${canonicalSlug}`);
  }

  const prophet = await getProphetBySlug(slug);
  if (!prophet) notFound();

  const references = getContentReferences(prophet.metadata);
  const storyStatus =
    typeof prophet.metadata?.content_status === "string"
      ? prophet.metadata.content_status
      : prophet.sections.length > 0
        ? "published"
        : "summary_only";

  return (
    <DetailShell
      sectionHref="/prophets"
      sectionLabel={t(isEnglish ? "en" : "ar", "prophets.page.prophets")}
      groupId="know"
      title={isEnglish ? prophet.nameEn : prophet.nameAr}
      subtitle={
        prophet.orderNum ? (isEnglish ? `Prophet ${prophet.orderNum}` : `النبي رقم ${prophet.orderNum}`) : null
      }
    >
      <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {(isEnglish ? prophet.birthPlaceEn : prophet.birthPlaceAr) && (
              <DetailCard className="p-5">
                <p className="text-xs text-brand-gold/50">{t(isEnglish ? "en" : "ar", "prophets.page.birth-upbringing-place")}</p>
                <p className="mt-2 text-sm leading-7 text-brand-emeraldDeep/85">
                  {isEnglish ? prophet.birthPlaceEn : prophet.birthPlaceAr}
                </p>
              </DetailCard>
            )}

            {(isEnglish ? prophet.deathPlaceEn : prophet.deathPlaceAr) && (
              <DetailCard className="p-5">
                <p className="text-xs text-brand-gold/50">{t(isEnglish ? "en" : "ar", "prophets.page.place-of-death")}</p>
                <p className="mt-2 text-sm leading-7 text-brand-emeraldDeep/85">
                  {isEnglish ? prophet.deathPlaceEn : prophet.deathPlaceAr}
                </p>
              </DetailCard>
            )}
          </div>

          {(isEnglish ? prophet.bioEn : prophet.bioAr) && (
            <section
              aria-labelledby="prophet-summary"
              className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-6"
            >
              <h2 id="prophet-summary" className="text-lg font-bold text-brand-gold">
                {t(isEnglish ? "en" : "ar", "prophets.page.profile")}
              </h2>
              <p className="mt-3 text-base leading-9 text-brand-emeraldDeep/85">
                {isEnglish ? prophet.bioEn : prophet.bioAr}
              </p>
            </section>
          )}

          <section
            aria-labelledby="content-status"
            className="rounded-2xl border border-brand-gold/15 bg-white/70 p-5"
          >
            <h2 id="content-status" className="text-base font-bold text-brand-gold">
              {t(isEnglish ? "en" : "ar", "prophets.page.content-status")}
            </h2>
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-brand-emeraldDeep/70">
              <span className="rounded-full border border-brand-gold/15 px-3 py-1">
                {storyStatus === "published"
                  ? (t(isEnglish ? "en" : "ar", "prophets.page.story-content-available"))
                  : storyStatus === "summary_only"
                    ? (t(isEnglish ? "en" : "ar", "prophets.page.only-the-profile-is-currently-available"))
                    : (t(isEnglish ? "en" : "ar", "prophets.page.content-follows-the-publishing-and-review"))
                }
              </span>
              <span className="rounded-full border border-brand-gold/15 px-3 py-1">
                {t(isEnglish ? "en" : "ar", "prophets.page.sources-and-references-are-shown-below-whe")}
              </span>
            </div>
          </section>
        {prophet.sections.length > 0 ? (
          <section className="space-y-6" aria-labelledby="prophet-story">
            <div>
              <h2 id="prophet-story" className="text-2xl font-bold text-brand-gold">
                {t(isEnglish ? "en" : "ar", "prophets.page.story-and-content")}
              </h2>
              <p className="mt-2 text-sm leading-7 text-brand-emeraldDeep/60">
                {t(isEnglish ? "en" : "ar", "prophets.page.content-is-shown-as-stored-in-the-publishe")}
              </p>
            </div>

            {prophet.sections.map((section, index) => (
              <DetailCard
                key={section.id || `${prophet.id}-section-${index}`}
                className="space-y-4 p-6"
                >
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-brand-gold/20 bg-brand-gold/10 text-xs font-bold text-brand-gold">
                    {index + 1}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xl font-bold text-brand-gold">
                        {isEnglish ? section.titleEn : section.titleAr}
                      </h3>

                      {section.sectionType &&
                        SECTION_TYPE_LABELS[section.sectionType] && (
                          <span className="rounded-full border border-brand-gold/15 px-2 py-0.5 text-xs text-brand-gold/55">
                            {isEnglish ? section.sectionType : SECTION_TYPE_LABELS[section.sectionType]}
                          </span>
                        )}
                    </div>
                  </div>
                </div>

                <p className="whitespace-pre-wrap pr-11 text-base leading-9 text-brand-cream/85">
                  {isEnglish ? section.contentEn : section.contentAr}
                </p>
              </DetailCard>
            ))}
          </section>
        ) : (
          <section className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-8 text-center">
            <h2 className="text-2xl font-bold text-brand-gold">
              {t(isEnglish ? "en" : "ar", "prophets.page.no-story-sections-are-published-yet")}
            </h2>
            <p className="mt-3 text-sm leading-8 text-brand-emeraldDeep/70">
              {t(isEnglish ? "en" : "ar", "prophets.page.only-profile-data-is-currently-available-n")}
            </p>
          </section>
        )}

        <ContentReferences references={references} />

        <section className="space-y-4 rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-8 text-center">
          <p className="font-arabic text-2xl leading-loose text-brand-cream">
            ﴿ تِلْكَ الرُّسُلُ فَضَّلْنَا بَعْضَهُمْ عَلَىٰ بَعْضٍ ﴾
          </p>
          <p className="text-sm text-brand-gold/60">سورة البقرة — الآية 253</p>

          <Link
            href="/prophets"
            className="inline-flex items-center gap-2 text-sm font-medium text-brand-gold transition-colors hover:text-brand-gold/80"
          >
            {t(isEnglish ? "en" : "ar", "prophets.page.back-to-all-prophets")}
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
  return skipPrerenderWhenReadFailed("/prophets/[slug]", mark, params);
}
