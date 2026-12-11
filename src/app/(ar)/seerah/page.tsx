import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";

import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import { SEERAH_ERAS, SEERAH_SOURCE, getSeerahStagesByEra } from "@/features/seerah/services/seerah";

export const metadata: Metadata = pageMetadata({
  title: "السيرة النبوية كاملة | ذِكرٌ",
  description:
    "السيرة النبوية في ٢٢ مرحلة متصلة من المولد إلى الوفاة، مقسومة مكة والمدينة، بمصدرها من سيرة ابن هشام.",
  path: "/seerah",
});

const AR = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const ar = (value: number) => String(value).split("").map((d) => AR[Number(d)] ?? d).join("");

export default function SeerahPage() {
  return (
    <main dir="rtl" className="min-h-screen">
      <section className="on-dark bg-gradient-to-b from-[#0A2A1E] via-[#0A2A1E] to-[#071A13] py-16 text-center">
        <Container className="space-y-4">
          <p className="text-sm tracking-widest text-brand-gold/60">٢٢ مرحلة · مكة والمدينة</p>
          <h1 className="text-4xl font-bold text-brand-gold md:text-5xl">السيرة النبوية كاملة</h1>
          <p className="mx-auto max-w-2xl leading-8 text-brand-cream/70">
            من العالم قبل البعثة إلى الوفاة، مرحلة ورا مرحلة على ترتيب ابن هشام. كل مرحلة لها ملخّصها
            ومصدرها، وروابط الآيات اللي بتتقاطع معاها، وتقدر تكمل من أي مرحلة للتالية.
          </p>
        </Container>
      </section>

      <Container className="space-y-10 py-12">
        {SEERAH_ERAS.map((era) => {
          const stages = getSeerahStagesByEra(era.id);
          return (
            <section key={era.id} className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-brand-cream/10 pb-3">
                <h2 className="text-2xl font-bold text-brand-gold">{era.title}</h2>
                <p className="text-sm text-brand-cream/50">{era.subtitle}</p>
              </div>
              <ol className="grid gap-3 sm:grid-cols-2">
                {stages.map((stage) => (
                  <li key={stage.slug}>
                    <Link
                      href={`/seerah/${stage.slug}`}
                      className="flex h-full flex-col gap-2 rounded-2xl border border-brand-gold/25 bg-white p-5 transition hover:border-brand-gold/60"
                    >
                      <span className="flex items-center justify-between gap-2 text-sm text-brand-cream/50">
                        <span>المرحلة {ar(stage.order)}</span>
                        <span>{stage.period}</span>
                      </span>
                      <span className="text-lg font-bold text-brand-gold">{stage.title}</span>
                      <span className="text-sm leading-7 text-brand-cream/70">{stage.summary}</span>
                      <span className="mt-auto text-sm text-brand-gold">اقرأ المرحلة ←</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}

        <section className="rounded-2xl border border-brand-cream/10 bg-white p-5 text-sm leading-7 text-brand-cream/60">
          <p className="font-bold text-brand-gold">المصدر والترخيص</p>
          <p className="mt-1">
            {SEERAH_SOURCE.work} لـ{SEERAH_SOURCE.author}. {SEERAH_SOURCE.license}. {SEERAH_SOURCE.note}
          </p>
          <p className="mt-2">
            كل مرحلة مربوطة بآياتها من المصحف، والغزوات والصحابة الموجودين في المنصة بيتوصلوا بها في
            الخطوة الجاية.
          </p>
        </section>
      </Container>
    </main>
  );
}
