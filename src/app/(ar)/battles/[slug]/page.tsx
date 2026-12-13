import type { Metadata } from "next";
import { DetailCard, DetailShell } from "@/features/sections/components/detail-shell";
import { getRequestLocale } from "@/lib/i18n/server";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { redirect } from "next/navigation";

import { pageMetadata } from "@/lib/site";
import {
  getBattleBySlug,
  getBattles,
  getCanonicalBattleSlug,
} from "@/features/battles/services/battles";
import { getConquestBySlug, getConquests } from "@/features/conquests/services/conquests";
import { ConquestDetail } from "@/features/conquests/components/conquest-detail";
import { readFailureMark, skipPrerenderWhenReadFailed } from "@/lib/data/prerender-safety";


export const revalidate = 3600;

async function generateStaticParamsUnsafe() {
  // Conquest slugs are served here too, so they are prerendered with the
  // battles instead of falling through to an on-demand render on every visit.
  const [battles, conquests] = await Promise.all([getBattles(), getConquests()]);
  return [
    ...battles.filter((battle) => battle.slug).map((battle) => ({ slug: battle.slug })),
    ...conquests.filter((conquest) => conquest.slug).map((conquest) => ({ slug: conquest.slug })),
  ];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const canonicalSlug = getCanonicalBattleSlug(slug);
  const result = await getBattleBySlug(canonicalSlug);

  // A conquest slug is served by this route now that the two sections are one.
  if (!result) {
    const conquest = await getConquestBySlug(slug);
    return pageMetadata({
      title: conquest?.conquest.name_ar ?? "فتح إسلامي",
      description:
        conquest?.conquest.description_ar?.slice(0, 160) ??
        "بيانات ومحطات تعليمية عن حدث تاريخي من مكتبة ذِكر.",
      path: `/battles/${slug}`,
      noindex: !conquest,
    });
  }

  return pageMetadata({
    title: result?.battle.name_ar ?? "غزوة",
    description:
      result?.battle.description_ar?.slice(0, 160) ??
      "بيانات ومحطات تعليمية من كتالوج الغزوات في منصة ذِكر.",
    path: `/battles/${canonicalSlug}`,
    noindex: !result,
  });
}

const EVENT_LABELS: Record<string, string> = {
  context: "السياق",
  preparation: "الاستعداد",
  battle: "الأحداث",
  story: "الأحداث",
  "turning-point": "التحول",
  outcome: "النتيجة",
  miracle: "الجانب الإيماني",
  lessons: "الدروس والعبر",
  lesson: "الدروس والعبر",
};

export default async function BattleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const canonicalSlug = getCanonicalBattleSlug(slug);

  if (canonicalSlug !== slug) {
    redirect(`/battles/${canonicalSlug}`);
  }

  const result = await getBattleBySlug(slug);
  if (!result) return <ConquestDetail slug={slug} />;

  const { battle, events } = result;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";

  const facts = [battle.date_hijri, battle.date_gregorian, battle.location_ar].filter(
    (fact): fact is string => Boolean(fact),
  );

  return (
    <DetailShell
      sectionHref="/battles"
      sectionLabel={isEnglish ? "Battles" : "الغزوات"}
      groupId="know"
      isEnglish={isEnglish}
      title={isEnglish ? battle.name_en ?? battle.name_ar : battle.name_ar}
      subtitle={isEnglish ? battle.name_ar : null}
      facts={facts}
    >
      <div className="space-y-8">
          {battle.description_ar && (
            <DetailCard>
              <p className="text-base leading-9 text-brand-emeraldDeep/85">
                {battle.description_ar}
              </p>
            </DetailCard>
          )}

        {events.length > 0 ? (
          <section className="space-y-5" aria-labelledby="battle-events">
            <div>
              <h2
                id="battle-events"
                className="text-2xl font-bold text-brand-gold"
              >
                المحطات والأحداث
              </h2>
              <p className="mt-2 text-sm leading-7 text-brand-cream/55">
                يعرض هذا القسم المحتوى الموجود في الكتالوج المنشور، مع الحفاظ
                على ترتيبه ونوع كل محطة.
              </p>
            </div>

            {events.map((event, index) => (
              <DetailCard key={event.id ?? index} className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-brand-gold/20 bg-brand-gold/10 text-xs font-bold text-brand-gold">
                    {index + 1}
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-brand-gold">
                      {event.title_ar}
                    </h3>
                    {event.event_type && EVENT_LABELS[event.event_type] && (
                      <span className="mt-1 inline-block text-xs text-brand-gold/55">
                        {EVENT_LABELS[event.event_type]}
                      </span>
                    )}
                  </div>
                </div>

                <p className="whitespace-pre-wrap pr-11 leading-9 text-brand-emeraldDeep/85">
                  {event.content_ar}
                </p>
              </DetailCard>
            ))}
          </section>
        ) : (
          <section className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-8 text-center">
            <h2 className="text-xl font-bold text-brand-gold">
              لا توجد محطات منشورة إضافية
            </h2>
            <p className="mt-3 leading-8 text-brand-emeraldDeep/65">
              تتوفر البيانات التعريفية فقط في الوقت الحالي، ولن يتم عرض قصة
              مصطنعة بدل المحتوى المنشور.
            </p>
          </section>
        )}

        <section className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-6 text-center">
          <p className="text-sm leading-8 text-brand-emeraldDeep/65">
            المادة التاريخية في هذا القسم تعليمية، وقد تختلف بعض التفاصيل بين
            المصادر؛ يُنصح بالرجوع إلى كتب السيرة والتاريخ المحققة عند الدراسة.
          </p>
          <Link
            href="/battles"
            className="mt-3 inline-flex text-sm text-brand-gold hover:text-brand-gold/80"
          >
            ← فهرس الغزوات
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
  return skipPrerenderWhenReadFailed("/battles/[slug]", mark, params);
}
