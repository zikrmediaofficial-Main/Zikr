import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { notFound } from "next/navigation";

import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import {
  SEERAH_SOURCE,
  getSeerahEraTitle,
  getSeerahNeighbours,
  getSeerahStage,
  getSeerahStages,
  getSeerahStagesByEra,
  SEERAH_ERAS,
} from "@/features/seerah/services/seerah";
import { getSeerahNarrative } from "@/features/seerah/services/seerah-narratives";
import { getRequestLocale } from "@/lib/i18n/server";

export const dynamic = "force-static";

export function generateStaticParams() {
  return getSeerahStages().map((stage) => ({ slug: stage.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const stage = getSeerahStage(slug);
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const title = stage ? (isEnglish ? stage.title_en ?? stage.title : stage.title) : null;
  const summary = stage ? (isEnglish ? stage.summary_en ?? stage.summary : stage.summary) : null;
  return pageMetadata({
    title: title
      ? isEnglish
        ? `${title} · The Prophetic Biography`
        : `${title} · السيرة النبوية | ذِكرٌ`
      : isEnglish
        ? "The Prophetic Biography"
        : "السيرة النبوية | ذِكرٌ",
    description:
      summary?.slice(0, 160) ??
      (isEnglish ? "A stage of the Prophetic biography with its source." : "مرحلة من السيرة النبوية بمصدرها."),
    path: `/seerah/${slug}`,
    noindex: !stage,
  });
}

const AR = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const ar = (value: number) => String(value).split("").map((d) => AR[Number(d)] ?? d).join("");

export default async function SeerahStagePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const stage = getSeerahStage(slug);
  if (!stage) notFound();

  const { previous, next } = getSeerahNeighbours(slug);
  const narrative = await getSeerahNarrative(slug);
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const era = SEERAH_ERAS.find((row) => row.id === stage.era);

  return (
    <main dir={isEnglish ? "ltr" : "rtl"} className="min-h-screen">
      <section className="on-dark bg-gradient-to-b from-[#0A2A1E] to-[#071A13] py-14">
        <Container className="space-y-3">
          <p className="text-sm text-brand-gold/60">
            <Link href="/seerah" className="hover:text-brand-gold">
              {isEnglish ? "The Prophetic Biography" : "السيرة النبوية"}
            </Link>{" "}
            · {isEnglish ? era?.title_en ?? getSeerahEraTitle(stage.era) : getSeerahEraTitle(stage.era)} ·{" "}
            {isEnglish
              ? `Stage ${stage.order} of ${getSeerahStages().length}`
              : `المرحلة ${ar(stage.order)} من ${ar(getSeerahStages().length)}`}
          </p>
          <h1 className="text-4xl font-bold text-brand-gold">
            {isEnglish ? stage.title_en ?? stage.title : stage.title}
          </h1>
          <p className="text-brand-cream/60">{isEnglish ? stage.period_en ?? stage.period : stage.period}</p>
        </Container>
      </section>

      <Container className="py-10">
        <div className="grid gap-8 lg:grid-cols-[15rem_1fr]">
          <aside className="order-2 lg:order-1 lg:sticky lg:top-24 lg:self-start">
            <nav
              className="rounded-2xl border border-brand-cream/10 bg-white p-4"
              aria-label={isEnglish ? "Seerah index" : "فهرس السيرة"}
            >
              <p className="mb-3 text-sm font-bold text-brand-gold">
                {isEnglish ? "Seerah index" : "فهرس السيرة"}
              </p>
              {SEERAH_ERAS.map((era) => (
                <div key={era.id} className="mb-4 last:mb-0">
                  <p className="mb-2 text-xs text-brand-cream/50">{isEnglish ? era?.title_en ?? era.title : era.title}</p>
                  <ol className="space-y-1">
                    {getSeerahStagesByEra(era.id).map((item) => (
                      <li key={item.slug}>
                        <Link
                          href={`/seerah/${item.slug}`}
                          aria-current={item.slug === stage.slug ? "page" : undefined}
                          className={
                            item.slug === stage.slug
                              ? "flex gap-2 rounded-lg bg-brand-gold/15 px-2 py-1.5 text-sm font-bold text-brand-gold"
                              : "flex gap-2 rounded-lg px-2 py-1.5 text-sm text-brand-cream/70 transition hover:bg-brand-cream/5 hover:text-brand-gold"
                          }
                        >
                          <span className="w-6 shrink-0 text-brand-cream/40">
                            {isEnglish ? item.order : ar(item.order)}
                          </span>
                          <span>{isEnglish ? item.title_en ?? item.title : item.title}</span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </nav>
          </aside>

          <div className="order-1 space-y-8 lg:order-2">
        <section className="rounded-2xl border border-brand-gold/25 bg-white p-6">
          <p className="text-lg leading-9 text-brand-cream/80">
            {isEnglish ? stage.summary_en ?? stage.summary : stage.summary}
          </p>
        </section>

        {isEnglish && narrative?.notice_en && (
          <section className="rounded-2xl border border-brand-gold/25 bg-brand-gold/5 p-5">
            <p className="text-sm leading-7 text-brand-cream/70">{narrative.notice_en}</p>
          </section>
        )}

        {narrative?.sections.map((section) => {
          // A stage with no English yet is a real state while the corpus is being written, so
          // narrow on the value itself rather than on a boolean derived from it: the page then
          // shows the Arabic and says why, instead of asserting the English is there.
          const bodyEn = section.body_en;
          const translated = Boolean(bodyEn);
          return (
            <section key={section.key} className="space-y-3">
              <h2 className="text-xl font-bold text-brand-gold">
                {isEnglish ? section.title_en ?? section.title : section.title}
              </h2>
              {isEnglish && !translated && (
                <p className="text-xs font-bold uppercase tracking-wide text-brand-gold/60">
                  Not translated yet: the Arabic text of this section is shown below.
                </p>
              )}
              <div
                className="rounded-2xl border border-brand-cream/10 bg-white p-6 text-[15px] leading-8 text-brand-cream/80"
                dir={isEnglish && translated ? "ltr" : "rtl"}
              >
                {isEnglish && bodyEn
                  ? bodyEn
                      .split(/\n{2,}/)
                      .map((paragraph, index) => {
                        // One rule for every quotation in the corpus: a paragraph that opens with
                        // the Arabic quotation mark is a quoted source, not our narration, and is
                        // marked by shape as well as by language.
                        const quoted = paragraph.trimStart().startsWith("«");
                        return (
                          <p
                            key={index}
                            dir={quoted ? "rtl" : "ltr"}
                            className={
                              quoted
                                ? "my-3 border-e-2 border-brand-gold/50 bg-brand-gold/5 py-2 pe-4 text-right"
                                : "my-3"
                            }
                          >
                            {paragraph.trim()}
                          </p>
                        );
                      })
                  : <span className="whitespace-pre-line">{section.body}</span>}
              </div>
            </section>
          );
        })}

        {(narrative?.contested.length ?? 0) ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-brand-gold">مواضع الخلاف بين المصادر</h2>
            <p className="text-sm text-brand-cream/60">
              هذه المواضع لا تُحسم في السرد، بل تُعرض بأقوالها حتى يرى القارئ أن في المسألة خلافًا.
            </p>
            <ul className="space-y-3">
              {(narrative?.contested ?? []).map((item) => (
                <li key={item.claim} className="rounded-2xl border border-brand-gold/25 bg-white p-5">
                  <p className="font-bold text-brand-gold">{item.claim}</p>
                  <p className="mt-2 text-sm leading-7 text-brand-cream/70">{item.positions}</p>
                  {item.resolution ? (
                    <p className="mt-2 text-sm leading-7 text-brand-cream/50">الموقف التحريري: {item.resolution}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {(narrative?.weakReports.length ?? 0) ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-brand-gold">أخبار منقولة بصيغتها</h2>
            <ul className="space-y-3">
              {(narrative?.weakReports ?? []).map((item) => (
                <li key={item.report} className="rounded-2xl border border-brand-cream/10 bg-white p-5">
                  <p className="font-bold text-brand-cream/80">{item.report}</p>
                  <p className="mt-2 text-sm leading-7 text-brand-cream/60">{item.grading}</p>
                  <p className="mt-1 text-xs text-brand-cream/40">المصدر: {item.source}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {(narrative?.notRecorded.length ?? 0) ? (
          <details className="rounded-2xl border border-brand-cream/10 bg-white p-5">
            <summary className="cursor-pointer text-sm font-bold text-brand-gold">
              ما لم يُكتب في هذه المرحلة، ولماذا
            </summary>
            <ul className="mt-3 space-y-2 text-sm leading-7 text-brand-cream/60">
              {(narrative?.notRecorded ?? []).map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="text-brand-gold">·</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {stage.ayahs?.length ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-brand-gold">آيات بتتقاطع مع المرحلة</h2>
            <ul className="space-y-2">
              {stage.ayahs.map((ayah) => (
                <li key={`${ayah.surah}-${ayah.from}`}>
                  <Link
                    href={`/quran/${ayah.surah}/${ayah.from}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-cream/10 bg-white px-4 py-3 text-sm text-brand-cream/70 transition hover:border-brand-gold/50"
                  >
                    <span>سورة {ayah.surah} · الآية {ar(ayah.from)}</span>
                    <span className="text-brand-cream/50">{ayah.note}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {stage.battles?.length ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-brand-gold">غزوات المرحلة</h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {stage.battles.map((battle) => (
                <li key={battle.slug}>
                  <Link
                    href={`/battles/${battle.slug}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-brand-cream/10 bg-white px-4 py-3 text-sm text-brand-cream/70 transition hover:border-brand-gold/50"
                  >
                    <span>{battle.name}</span>
                    <span className="text-brand-cream/50">الغزوة ←</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="rounded-2xl border border-brand-cream/10 bg-white p-5 text-sm leading-7 text-brand-cream/60">
          <p className="font-bold text-brand-gold">المصدر</p>
          <p className="mt-1">
            {SEERAH_SOURCE.work} لـ{SEERAH_SOURCE.author}. {SEERAH_SOURCE.license}. السرد المفصّل فوق مبنيّ على
            هذه الأعمال، وكل فقرة فيه تحمل إحالتها، ومصادر كل مرحلة مذكورة في آخرها.
          </p>
          {stage.locator ? (
            <p className="mt-2 text-brand-cream/50">موضعه في الكتاب: {stage.locator}</p>
          ) : null}
        </section>

        <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-cream/10 pt-5">
          {previous ? (
            <Link href={`/seerah/${previous.slug}`} className="text-sm text-brand-gold hover:underline">
              → المرحلة السابقة: {previous.title}
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link href={`/seerah/${next.slug}`} className="text-sm text-brand-gold hover:underline">
              المرحلة التالية: {next.title} ←
            </Link>
          ) : (
            <span />
          )}
        </nav>
          </div>
        </div>
      </Container>
    </main>
  );
}
