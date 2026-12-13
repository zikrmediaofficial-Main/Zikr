import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";

import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import { t } from "@/lib/i18n/messages";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  SEERAH_ERAS,
  getSeerahStages,
  getSeerahStagesByEra,
  seerahEraText,
  seerahNumber,
  seerahSourceText,
  seerahStageText,
} from "@/features/seerah/services/seerah";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title:
      locale === "en"
        ? "The Prophet's Biography"
        : "السيرة النبوية كاملة | ذِكرٌ",
    description:
      locale === "en"
        ? "The Prophetic biography in 22 connected stages, from birth to death, covering Mecca and Medina, sourced to Ibn Hisham."
        : "السيرة النبوية في ٢٢ مرحلة متصلة من المولد إلى الوفاة، مقسومة مكة والمدينة، بمصدرها من سيرة ابن هشام.",
    path: "/seerah",
  });
}

export default async function SeerahPage() {
  const locale = await getRequestLocale();
  const source = seerahSourceText(locale);
  const stageCount = getSeerahStages().length;
  const sourceLine =
    locale === "en"
      ? `${source.work}, by ${source.author}. ${source.license}. ${source.note}`
      : `${source.work} لـ${source.author}. ${source.license}. ${source.note}`;

  return (
    <main dir={locale === "en" ? "ltr" : "rtl"} className="min-h-screen">
      <section className="on-dark bg-gradient-to-b from-[#0A2A1E] via-[#0A2A1E] to-[#071A13] py-16 text-center">
        <Container className="space-y-4">
          <p className="text-sm tracking-widest text-brand-gold/60">
            {seerahNumber(stageCount, locale)}
            {t(locale, "seerah.page.stages")} ·{" "}
            {t(locale, "seerah.page.mecca-and-medina")}
          </p>
          <h1 className="text-4xl font-bold text-brand-gold md:text-5xl">
            {t(locale, "seerah.page.title")}
          </h1>
          <p className="mx-auto max-w-2xl leading-8 text-brand-cream/70">
            {t(locale, "seerah.page.intro")}
          </p>
        </Container>
      </section>

      <Container className="space-y-10 py-12">
        {SEERAH_ERAS.map(era => {
          const stages = getSeerahStagesByEra(era.id);
          const eraText = seerahEraText(era, locale);
          return (
            <section key={era.id} className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-brand-cream/10 pb-3">
                <h2 className="text-2xl font-bold text-brand-gold">
                  {eraText.title}
                </h2>
                <p className="text-sm text-brand-cream/50">
                  {eraText.subtitle}
                </p>
              </div>
              <ol className="grid gap-3 sm:grid-cols-2">
                {stages.map(stage => {
                  const stageText = seerahStageText(stage, locale);
                  return (
                    <li key={stage.slug}>
                      <Link
                        href={`/seerah/${stage.slug}`}
                        className="flex h-full flex-col gap-2 rounded-2xl border border-brand-gold/25 bg-white p-5 transition hover:border-brand-gold/60"
                      >
                        <span className="flex items-center justify-between gap-2 text-sm text-brand-cream/50">
                          <span>
                            {t(locale, "seerah.page.stage-number")}
                            {seerahNumber(stage.order, locale)}
                          </span>
                          <span>{stageText.period}</span>
                        </span>
                        <span className="text-lg font-bold text-brand-gold">
                          {stageText.title}
                        </span>
                        <span className="text-sm leading-7 text-brand-cream/70">
                          {stageText.summary}
                        </span>
                        <span className="mt-auto text-sm text-brand-gold">
                          {t(locale, "seerah.page.read-the-stage")}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}

        <section className="rounded-2xl border border-brand-cream/10 bg-white p-5 text-sm leading-7 text-brand-cream/60">
          <p className="font-bold text-brand-gold">
            {t(locale, "seerah.page.source-and-licence")}
          </p>
          <p className="mt-1">{sourceLine}</p>
          <p className="mt-2">{t(locale, "seerah.page.next-links")}</p>
        </section>
      </Container>
    </main>
  );
}
