import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { notFound } from "next/navigation";

import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import { t } from "@/lib/i18n/messages";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  getSeerahEraTitle,
  getSeerahNeighbours,
  getSeerahStage,
  getSeerahStages,
  getSeerahStagesByEra,
  seerahAyahNote,
  seerahBattleName,
  seerahEraText,
  seerahNumber,
  seerahSourceText,
  seerahStageText,
  SEERAH_ERAS,
} from "@/features/seerah/services/seerah";

export const dynamic = "force-static";

export function generateStaticParams() {
  return getSeerahStages().map(stage => ({ slug: stage.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const stage = getSeerahStage(slug);
  if (!stage) {
    return pageMetadata({
      title:
        locale === "en" ? "The Prophet's Biography" : "السيرة النبوية | ذِكرٌ",
      description: t(locale, "seerah.stage.not-found"),
      path: `/seerah/${slug}`,
      noindex: true,
    });
  }
  const stageText = seerahStageText(stage, locale);
  return pageMetadata({
    title:
      locale === "en"
        ? `${stageText.title} | The Prophet's Biography`
        : `${stage.title} · السيرة النبوية | ذِكرٌ`,
    description: stageText.summary.slice(0, 160),
    path: `/seerah/${slug}`,
  });
}

export default async function SeerahStagePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const stage = getSeerahStage(slug);
  if (!stage) notFound();

  const { previous, next } = getSeerahNeighbours(slug);
  const stageText = seerahStageText(stage, locale);
  const source = seerahSourceText(locale);
  const total = getSeerahStages().length;
  const sourceLine =
    locale === "en"
      ? `${source.work}, by ${source.author}. ${source.license}. ${source.note}`
      : `${source.work} لـ${source.author}. ${source.license}. ${source.note}`;

  return (
    <main dir={locale === "en" ? "ltr" : "rtl"} className="min-h-screen">
      <section className="on-dark bg-gradient-to-b from-[#0A2A1E] to-[#071A13] py-14">
        <Container className="space-y-3">
          <p className="text-sm text-brand-gold/60">
            <Link href="/seerah" className="hover:text-brand-gold">
              {t(locale, "seerah.page.biography")}
            </Link>{" "}
            · {getSeerahEraTitle(stage.era, locale)} ·{" "}
            {t(locale, "seerah.page.stage-number")}
            {seerahNumber(stage.order, locale)}
            {t(locale, "seerah.page.of")}
            {seerahNumber(total, locale)}
          </p>
          <h1 className="text-4xl font-bold text-brand-gold">
            {stageText.title}
          </h1>
          <p className="text-brand-cream/60">{stageText.period}</p>
        </Container>
      </section>

      <Container className="py-10">
        <div className="grid gap-8 lg:grid-cols-[15rem_1fr]">
          <aside className="order-2 lg:order-1 lg:sticky lg:top-24 lg:self-start">
            <nav
              className="rounded-2xl border border-brand-cream/10 bg-white p-4"
              aria-label={t(locale, "seerah.stage.index")}
            >
              <p className="mb-3 text-sm font-bold text-brand-gold">
                {t(locale, "seerah.stage.index")}
              </p>
              {SEERAH_ERAS.map(era => {
                const eraText = seerahEraText(era, locale);
                return (
                  <div key={era.id} className="mb-4 last:mb-0">
                    <p className="mb-2 text-xs text-brand-cream/50">
                      {eraText.title}
                    </p>
                    <ol className="space-y-1">
                      {getSeerahStagesByEra(era.id).map(item => (
                        <li key={item.slug}>
                          <Link
                            href={`/seerah/${item.slug}`}
                            aria-current={
                              item.slug === stage.slug ? "page" : undefined
                            }
                            className={
                              item.slug === stage.slug
                                ? "flex gap-2 rounded-lg bg-brand-gold/15 px-2 py-1.5 text-sm font-bold text-brand-gold"
                                : "flex gap-2 rounded-lg px-2 py-1.5 text-sm text-brand-cream/70 transition hover:bg-brand-cream/5 hover:text-brand-gold"
                            }
                          >
                            <span className="w-6 shrink-0 text-brand-cream/40">
                              {seerahNumber(item.order, locale)}
                            </span>
                            <span>{seerahStageText(item, locale).title}</span>
                          </Link>
                        </li>
                      ))}
                    </ol>
                  </div>
                );
              })}
            </nav>
          </aside>

          <div className="order-1 space-y-8 lg:order-2">
            <section className="rounded-2xl border border-brand-gold/25 bg-white p-6">
              <p className="text-lg leading-9 text-brand-cream/80">
                {stageText.summary}
              </p>
            </section>

            {stage.ayahs?.length ? (
              <section className="space-y-3">
                <h2 className="text-xl font-bold text-brand-gold">
                  {t(locale, "seerah.stage.verses")}
                </h2>
                <ul className="space-y-2">
                  {stage.ayahs.map(ayah => (
                    <li key={`${ayah.surah}-${ayah.from}`}>
                      <Link
                        href={`/quran/${ayah.surah}/${ayah.from}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-cream/10 bg-white px-4 py-3 text-sm text-brand-cream/70 transition hover:border-brand-gold/50"
                      >
                        <span>
                          {t(locale, "seerah.stage.surah")}
                          {ayah.surah} · {t(locale, "seerah.stage.verse")}
                          {seerahNumber(ayah.from, locale)}
                        </span>
                        <span className="text-brand-cream/50">
                          {seerahAyahNote(ayah.note, ayah.noteEn, locale)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {stage.battles?.length ? (
              <section className="space-y-3">
                <h2 className="text-xl font-bold text-brand-gold">
                  {t(locale, "seerah.stage.battles")}
                </h2>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {stage.battles.map(battle => (
                    <li key={battle.slug}>
                      <Link
                        href={`/battles/${battle.slug}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-brand-cream/10 bg-white px-4 py-3 text-sm text-brand-cream/70 transition hover:border-brand-gold/50"
                      >
                        <span>{seerahBattleName(battle, locale)}</span>
                        <span className="text-brand-cream/50">
                          {t(locale, "seerah.stage.open-battle")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section className="rounded-2xl border border-brand-cream/10 bg-white p-5 text-sm leading-7 text-brand-cream/60">
              <p className="font-bold text-brand-gold">
                {t(locale, "seerah.page.source")}
              </p>
              <p className="mt-1">{sourceLine}</p>
              {stageText.locator ? (
                <p className="mt-2 text-brand-cream/50">
                  {t(locale, "seerah.stage.place-in-the-book")}
                  {stageText.locator}
                </p>
              ) : null}
            </section>

            <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-cream/10 pt-5">
              {previous ? (
                <Link
                  href={`/seerah/${previous.slug}`}
                  className="text-sm text-brand-gold hover:underline"
                >
                  {t(locale, "seerah.stage.previous")}
                  {seerahStageText(previous, locale).title}
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link
                  href={`/seerah/${next.slug}`}
                  className="text-sm text-brand-gold hover:underline"
                >
                  {t(locale, "seerah.stage.next")}
                  {seerahStageText(next, locale).title}
                  {t(locale, "seerah.stage.next-arrow")}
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
