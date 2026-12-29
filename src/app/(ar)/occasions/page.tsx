import { LocaleLink as Link } from "@/components/layout/locale-link";
import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { getRequestLocale } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/site";
import { getUpcomingOccasionsState, relatedHref } from "@/features/occasions/services/occasions";

// The catalogue lives behind the admin Supabase client, which the build does not have.
// A prerendered list here baked an empty page and told visitors there was nothing
// while three occasions were upcoming, so this page reads at request time instead.
// ISR, not a render per request. force-dynamic here meant the build never prerendered this page
// and every visitor paid for a render: measured 2026-12-29, /en/ramadan and /ramadan answered
// with no cache header at all and 13 to 38 percent of them died as error 1102 under a burst.
// The occasions hub counts down at render time, so minutes rather than the hour.
export const revalidate = 900;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  return pageMetadata({
    title: isEnglish ? "Islamic occasions" : "المناسبات والأعياد",
    description: isEnglish
      ? "Upcoming Islamic occasions and Egyptian holidays, with the material ZIKR has prepared for each one."
      : "المناسبات الإسلامية والأعياد المصرية القادمة، وما أعدّته منصة ذِكر لكل مناسبة من أذكار وأدعية ومقالات.",
    path: "/occasions",
  });
}

const TYPE_LABELS: Record<string, { ar: string; en: string }> = {
  article: { ar: "مقال", en: "Article" },
  dua: { ar: "دعاء", en: "Supplication" },
  video: { ar: "فيديو", en: "Video" },
  story: { ar: "قصة", en: "Story" },
  reciter: { ar: "قارئ", en: "Reciter" },
};

function dateLabel(isoDate: string, isEnglish: boolean): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString(isEnglish ? "en-GB" : "ar-EG", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * What to say about how sure the date is. A Hijri date is a calculation until a body announces it,
 * and the calculation can be a day out: for Ramadan 1448 it says 8 February while Dar al-Ifta
 * announces on the evening of 7 February and may say 9. Printing the calculation without saying so
 * is the page making a claim the world has not made, and a countdown to it is a stronger claim still.
 */
function confidenceNote(confidence: string, isEnglish: boolean): string | null {
  if (confidence === "calculated") {
    return isEnglish
      ? "Calculated date, may move by a day. The countdown is provisional."
      : "تاريخ محسوب فلكيًا، ممكن يتغيّر يوم. العدّ تقديري.";
  }
  if (confidence === "announced") {
    return isEnglish ? "Announced date" : "تاريخ مُعلن";
  }
  return null;
}

function awayLabel(days: number, isEnglish: boolean): string {
  if (days === 0) return isEnglish ? "Today" : "اليوم";
  if (days === 1) return isEnglish ? "Tomorrow" : "غدًا";
  return isEnglish ? `In ${days} days` : `بعد ${days} يومًا`;
}

export default async function OccasionsPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const catalogue = await getUpcomingOccasionsState();
  const occasions = catalogue.ok ? catalogue.occasions : [];

  return (
    <Container className="py-12 space-y-8 max-w-4xl" dir={isEnglish ? "ltr" : "rtl"}>
      <header className="space-y-3 text-center">
        <h1 className="text-3xl font-bold text-brand-gold">
          {isEnglish ? "Occasions and holidays" : "المناسبات والأعياد"}
        </h1>
        <p className="text-sm leading-7 text-brand-cream/70">
          {isEnglish
            ? "Occasions coming up, with the material we have prepared for each one. Dates follow the Umm al-Qura calendar."
            : "المناسبات القادمة، وما أعددناه لكل مناسبة من مواد. التواريخ الهجرية على تقويم أم القرى."}
        </p>
      </header>

      {!catalogue.ok ? (
        <p className="rounded-3xl border border-brand-gold/15 bg-black/20 p-6 text-center text-sm text-brand-cream/60">
          {isEnglish
            ? "The occasions catalogue could not be loaded just now. Nothing has been changed or removed; try again in a moment."
            : "تعذّر تحميل المناسبات دلوقتي. مفيش حاجة اتغيرت أو اتشالت، جرّب تاني بعد شوية."}
        </p>
      ) : occasions.length === 0 ? (
        <p className="rounded-3xl border border-brand-gold/15 bg-black/20 p-6 text-center text-sm text-brand-cream/60">
          {isEnglish
            ? "No published occasions are coming up in the next months."
            : "لا توجد مناسبات منشورة قادمة في الأشهر القادمة."}
        </p>
      ) : (
        <ul className="space-y-4">
          {occasions.map((occasion) => (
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
                  {confidenceNote(occasion.confidence, isEnglish) ? (
                    <span className="mt-1 block text-[11px] text-brand-cream/35">
                      {confidenceNote(occasion.confidence, isEnglish)}
                    </span>
                  ) : null}
                </p>
              </div>

              {occasion.descriptionAr ? (
                <p className="mt-2 text-sm leading-7 text-brand-cream/70">{occasion.descriptionAr}</p>
              ) : null}

              {occasion.reminders.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {occasion.reminders.map((reminder) => (
                    <span
                      key={`${occasion.slug}-${reminder.daysBefore}`}
                      className="rounded-full border border-brand-gold/25 bg-brand-gold/5 px-3 py-1 text-[11px] text-brand-cream/70"
                    >
                      {reminder.titleAr}
                      {reminder.remindOn ? ` · ${dateLabel(reminder.remindOn, isEnglish)}` : ""}
                    </span>
                  ))}
                </div>
              ) : null}

              {occasion.related.length > 0 ? (
                <div className="mt-4">
                  <h3 className="text-xs font-bold text-brand-cream/50">
                    {isEnglish ? "Prepared for this occasion" : "أعددناه لهذه المناسبة"}
                  </h3>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {occasion.related.map((relation) => {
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
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <p className="text-center text-xs text-brand-cream/40">
        <Link className="me-4 inline-flex min-h-11 items-center font-semibold text-brand-emerald underline underline-offset-4" href="/ramadan" prefetch={false}>
          {isEnglish ? "Open the Ramadan guide" : "افتح دليل رمضان"}
        </Link>
        <Link className="text-brand-gold" href="/sections">
          {isEnglish ? "Browse all sections" : "تصفّح كل الأقسام"}
        </Link>
      </p>
    </Container>
  );
}
