import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";

import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import { getBattles, getCanonicalBattleSlug } from "@/features/battles/services/battles";

export const metadata: Metadata = pageMetadata({
  title: "الغزوات والفتوحات",
  description:
    "فهرس واحد للغزوات والفتوحات الواردة في مكتبة ذِكر، مع التواريخ والمواقع والمحطات التعليمية المتاحة.",
  path: "/battles",
});

export const revalidate = 3600;

export default async function BattlesPage() {
  const battles = await getBattles();

  return (
    <main className="min-h-screen" dir="rtl">
      <section className="relative overflow-hidden on-dark bg-gradient-to-b from-[#1a0a0a] via-[#0A2A1E] to-[#071A13] py-20 text-center">
        <Container className="relative space-y-6">
          <p className="font-arabic text-sm tracking-widest text-brand-gold/60">
            ﴿ كَمْ مِّن فِئَةٍ قَلِيلَةٍ غَلَبَتْ فِئَةً كَثِيرَةً بِإِذْنِ اللَّهِ ﴾
          </p>
          <h1 className="font-arabic text-5xl font-bold leading-tight text-brand-gold md:text-6xl">
            الغزوات والفتوحات
          </h1>
          <p className="mx-auto max-w-2xl text-lg leading-8 text-brand-cream/70">
            فهرس زمني للمادة المنشورة، مع التفريق بين السرد التعليمي والمصدر
            التاريخي عند توفر بياناته.
          </p>
          <div className="flex justify-center">
            <div>
              <p className="text-3xl font-bold text-brand-gold">
                {battles.length.toLocaleString("ar-EG")}
              </p>
              <p className="text-xs text-brand-cream/50">
                سجلًا متاحًا في الكتالوج
              </p>
            </div>
          </div>
        </Container>
      </section>

      <Container className="space-y-8 py-12">
        <nav aria-label="الغزوات والفتوحات" className="flex flex-wrap gap-2">
          <Link
            href="/battles"
            aria-current="page"
            className="rounded-full border border-brand-gold bg-brand-gold/15 px-5 py-2 text-sm font-semibold text-brand-gold"
          >
            الغزوات
          </Link>
          <Link
            href="/battles/conquests"
            className="rounded-full border border-brand-cream/15 px-5 py-2 text-sm font-semibold text-brand-cream/70 transition-colors hover:border-brand-gold/40 hover:text-brand-gold"
          >
            الفتوحات
          </Link>
        </nav>

        {battles.length > 0 ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {battles.map((battle, index) => (
              <Link
                key={battle.id}
                href={"/battles/" + getCanonicalBattleSlug(battle.slug)}
                className="group block"
              >
                <article className="surface-card flex h-full flex-col p-5 group-hover:-translate-y-0.5">
                  <div className="mb-3 flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-emerald text-sm font-bold text-brand-cream">
                      {battle.order_num ?? index + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="card-title">{battle.name_ar}</h2>
                      {battle.name_en && (
                        <p className="card-subtitle mt-1" dir="ltr">
                          {battle.name_en}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[0.8125rem] font-medium text-ink-faint">
                    {battle.date_hijri && <span>{battle.date_hijri}</span>}
                    {battle.location_ar && <span>• {battle.location_ar}</span>}
                  </div>

                  {battle.description_ar && (
                    <p className="card-body mt-3 line-clamp-3">
                      {battle.description_ar}
                    </p>
                  )}

                  <span className="card-action mt-4 group-hover:underline group-hover:underline-offset-[3px]">
                    اقرأ التفاصيل ←
                  </span>
                </article>
              </Link>
            ))}
          </div>
        ) : (
          <section className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-8 text-center">
            <h2 className="text-xl font-bold text-brand-gold">
              لا توجد سجلات منشورة حاليًا
            </h2>
            <p className="mt-3 text-sm leading-7 text-brand-cream/60">
              تعذر تحميل كتالوج الغزوات. حاول فتح الصفحة مرة أخرى.
            </p>
          </section>
        )}

        <section className="space-y-4 rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-8 text-center">
          <p className="font-arabic text-2xl leading-loose text-brand-cream">
            ﴿ يَا أَيُّهَا الَّذِينَ آمَنُوا إِن تَنصُرُوا اللَّهَ يَنصُرْكُمْ وَيُثَبِّتْ أَقْدَامَكُمْ ﴾
          </p>
          <p className="text-sm text-brand-gold/60">سورة محمد — الآية 7</p>
        </section>
      </Container>
    </main>
  );
}
