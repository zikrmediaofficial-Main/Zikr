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

export const dynamic = "force-static";

export function generateStaticParams() {
  return getSeerahStages().map((stage) => ({ slug: stage.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const stage = getSeerahStage(slug);
  return pageMetadata({
    title: stage ? `${stage.title} · السيرة النبوية | ذِكرٌ` : "السيرة النبوية | ذِكرٌ",
    description: stage?.summary.slice(0, 160) ?? "مرحلة من السيرة النبوية بمصدرها.",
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

  return (
    <main dir="rtl" className="min-h-screen">
      <section className="on-dark bg-gradient-to-b from-[#0A2A1E] to-[#071A13] py-14">
        <Container className="space-y-3">
          <p className="text-sm text-brand-gold/60">
            <Link href="/seerah" className="hover:text-brand-gold">
              السيرة النبوية
            </Link>{" "}
            · {getSeerahEraTitle(stage.era)} · المرحلة {ar(stage.order)} من {ar(getSeerahStages().length)}
          </p>
          <h1 className="text-4xl font-bold text-brand-gold">{stage.title}</h1>
          <p className="text-brand-cream/60">{stage.period}</p>
        </Container>
      </section>

      <Container className="py-10">
        <div className="grid gap-8 lg:grid-cols-[15rem_1fr]">
          <aside className="order-2 lg:order-1 lg:sticky lg:top-24 lg:self-start">
            <nav className="rounded-2xl border border-brand-cream/10 bg-white p-4" aria-label="فهرس السيرة">
              <p className="mb-3 text-sm font-bold text-brand-gold">فهرس السيرة</p>
              {SEERAH_ERAS.map((era) => (
                <div key={era.id} className="mb-4 last:mb-0">
                  <p className="mb-2 text-xs text-brand-cream/50">{era.title}</p>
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
                          <span className="w-6 shrink-0 text-brand-cream/40">{ar(item.order)}</span>
                          <span>{item.title}</span>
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
          <p className="text-lg leading-9 text-brand-cream/80">{stage.summary}</p>
        </section>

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
            {SEERAH_SOURCE.work} لـ{SEERAH_SOURCE.author}. {SEERAH_SOURCE.license}. الملخّص اللي فوق تحريري
            ومكتوب بإيد، ونقل النص الكامل مرحلة مرحلة لسه شغل جاي.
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
