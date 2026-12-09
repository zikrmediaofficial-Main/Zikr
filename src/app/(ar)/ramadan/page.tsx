import Link from "next/link";
import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { getRequestLocale } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/site";
import { getUpcomingOccasionsState, relatedHref } from "@/features/occasions/services/occasions";

// Static content: nothing here depends on the visitor, so it prerenders at build.
// The season rows come from the occasions catalogue, which is read through the admin
// Supabase client. The build has no service-role key, so prerendering this page baked an
// empty season and told visitors nothing was scheduled. Read it at request time instead.
export const dynamic = "force-dynamic";

/**
 * The Ramadan season page is the occasions catalogue seen through one lens: the same rows,
 * the same resolved dates and the same linked material, grouped in the order a reader meets
 * them. It adds no claims of its own beyond the dates, so nothing here needs separate review.
 */
const SEASON_SLUGS = [
  "mid-shaban",
  "ramadan",
  "ramadan-last-ten",
  "laylat-al-qadr",
  "eid-al-fitr",
  "shawwal-six",
] as const;

const TYPE_LABELS: Record<string, { ar: string; en: string }> = {
  article: { ar: "مقال", en: "Article" },
  dua: { ar: "دعاء", en: "Supplication" },
  video: { ar: "فيديو", en: "Video" },
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  return pageMetadata({
    title: isEnglish ? "Ramadan" : "رمضان",
    description: isEnglish
      ? "When Ramadan, the last ten nights, Laylat al-Qadr and Eid al-Fitr fall this year, with the material ZIKR has prepared for each."
      : "مواعيد رمضان والعشر الأواخر وليلة القدر وعيد الفطر، وما أعدّته منصة ذِكر لكل واحدة منها.",
    path: "/ramadan",
  });
}

function dateLabel(isoDate: string, isEnglish: boolean): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString(isEnglish ? "en-GB" : "ar-EG", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function awayLabel(days: number, isEnglish: boolean): string {
  if (days === 0) return isEnglish ? "Today" : "اليوم";
  if (days === 1) return isEnglish ? "Tomorrow" : "غدًا";
  return isEnglish ? `In ${days} days` : `بعد ${days} يومًا`;
}

export default async function RamadanPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const catalogue = await getUpcomingOccasionsState();
  const occasions = catalogue.ok ? catalogue.occasions : [];
  const bySlug = new Map(occasions.map(occasion => [occasion.slug, occasion]));
  const season = SEASON_SLUGS.map(slug => bySlug.get(slug)).filter(
    (occasion): occasion is NonNullable<typeof occasion> => Boolean(occasion),
  );
  const ramadan = bySlug.get("ramadan");

  return (
    <Container className="py-12 space-y-8 max-w-4xl" dir={isEnglish ? "ltr" : "rtl"}>
      <header className="space-y-3 text-center">
        <h1 className="text-3xl font-bold text-brand-gold">{isEnglish ? "Ramadan" : "رمضان"}</h1>
        {ramadan ? (
          <p className="text-sm leading-7 text-brand-cream/70">
            {isEnglish
              ? `Ramadan begins on ${dateLabel(ramadan.date, true)}, ${awayLabel(ramadan.daysAway, true).toLowerCase()}. Dates follow the Umm al-Qura calendar and may shift with the sighting.`
              : `يبدأ رمضان في ${dateLabel(ramadan.date, false)}، ${awayLabel(ramadan.daysAway, false)}. التواريخ على تقويم أم القرى وقد تتغير بحسب الرؤية.`}
          </p>
        ) : !catalogue.ok ? (
          <p className="text-sm leading-7 text-brand-cream/70">
            {isEnglish
              ? "The Ramadan dates could not be loaded just now. Nothing has been changed; try again in a moment."
              : "تعذّر تحميل مواعيد رمضان دلوقتي. مفيش حاجة اتغيرت، جرّب تاني بعد شوية."}
          </p>
        ) : (
          <p className="text-sm leading-7 text-brand-cream/70">
            {isEnglish
              ? "The Ramadan dates for this year are not published yet."
              : "مواعيد رمضان لهذا العام لم تُنشر بعد."}
          </p>
        )}
      </header>

      {!catalogue.ok ? (
        <p className="rounded-3xl border border-brand-gold/15 bg-black/20 p-6 text-center text-sm text-brand-cream/60">
          {isEnglish
            ? "The season schedule could not be loaded just now. Nothing has been changed or removed; try again in a moment."
            : "تعذّر تحميل جدول الموسم دلوقتي. مفيش حاجة اتغيرت أو اتشالت، جرّب تاني بعد شوية."}
        </p>
      ) : season.length === 0 ? (
        <p className="rounded-3xl border border-brand-gold/15 bg-black/20 p-6 text-center text-sm text-brand-cream/60">
          {isEnglish ? "Nothing is scheduled yet." : "لا يوجد شيء مجدول بعد."}
        </p>
      ) : (
        <ul className="space-y-4">
          {season.map(occasion => (
            <li
              key={occasion.id}
              id={occasion.slug}
              className="scroll-mt-24 rounded-3xl border border-brand-gold/15 bg-black/20 p-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xl font-bold text-brand-gold">
                  {isEnglish ? occasion.titleEn || occasion.titleAr : occasion.titleAr}
                </h2>
                <p className="text-xs text-brand-cream/50">
                  {dateLabel(occasion.date, isEnglish)} · {awayLabel(occasion.daysAway, isEnglish)}
                </p>
              </div>

              {occasion.descriptionAr ? (
                <p className="mt-2 text-sm leading-7 text-brand-cream/70">{occasion.descriptionAr}</p>
              ) : null}

              {occasion.related.length > 0 ? (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {occasion.related.map(relation => {
                    const href = relatedHref(relation.type, relation.slug);
                    if (!href) return null;
                    const label = TYPE_LABELS[relation.type]?.[isEnglish ? "en" : "ar"] ?? relation.type;
                    return (
                      <li key={`${relation.type}-${relation.slug}`}>
                        <Link
                          href={href}
                          className="rounded-full border border-brand-gold/25 px-3 py-1 text-xs text-brand-gold hover:bg-brand-gold/10"
                        >
                          {label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <p className="text-center text-xs text-brand-cream/40">
        <Link className="text-brand-gold" href="/occasions">
          {isEnglish ? "All occasions and holidays" : "كل المناسبات والأعياد"}
        </Link>
      </p>
    </Container>
  );
}
