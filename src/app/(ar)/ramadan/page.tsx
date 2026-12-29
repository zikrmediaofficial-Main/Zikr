import { t } from "@/lib/i18n/messages";
import type { Metadata } from "next";
import { getRequestLocale } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/site";
import { getUpcomingOccasionsState, relatedHref } from "@/features/occasions/services/occasions";
import { RamadanPage } from "@/features/ramadan/components/ramadan-page";

// The section is the reader's own month: the governorate, the khatmah progress and
// the timings all come from the device, and the season rows come from the occasions
// catalogue, which is read through the admin Supabase client. The build has no
// service-role key, so prerendering this page baked an empty season and told
// visitors nothing was scheduled. Read it at request time instead.
// ISR, not a render per request. force-dynamic here meant the build never prerendered this page
// and every visitor paid for a render: measured 2026-12-29, /en/ramadan and /ramadan answered
// with no cache header at all and 13 to 38 percent of them died as error 1102 under a burst.
// The month page counts down like /occasions.
export const revalidate = 900;

/**
 * The Ramadan section.
 *
 * The season rows are the occasions catalogue seen through one lens: the same
 * rows, the same resolved dates and the same linked material, grouped in the order
 * a reader meets them. Everything else on the page is the reader's own: their
 * governorate's times, their khatmah marks, the station that plays while they read.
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
    title: t(isEnglish ? "en" : "ar", "ramadan.page.ramadan"),
    description: t(isEnglish ? "en" : "ar", "ramadan.page.when-ramadan-the-last-ten-nights-laylat-al"),
    path: "/ramadan",
  });
}

export default async function RamadanRoute() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const catalogue = await getUpcomingOccasionsState();
  const occasions = catalogue.ok ? catalogue.occasions : [];
  const bySlug = new Map(occasions.map((occasion) => [occasion.slug, occasion]));
  const season = SEASON_SLUGS.map((slug) => bySlug.get(slug)).filter(
    (occasion): occasion is NonNullable<typeof occasion> => Boolean(occasion),
  );
  const ramadan = bySlug.get("ramadan");

  const seasonRows = season.map((occasion) => ({
    id: occasion.id,
    slug: occasion.slug,
    titleAr: occasion.titleAr,
    titleEn: occasion.titleEn ?? "",
    date: occasion.date,
    daysAway: occasion.daysAway,
    confidence: occasion.confidence,
    links: occasion.related
      .map((relation) => {
        const href = relatedHref(relation.type, relation.slug);
        if (!href) return null;
        const label = TYPE_LABELS[relation.type]?.[isEnglish ? "en" : "ar"] ?? relation.type;
        return { label, href };
      })
      .filter((link): link is { label: string; href: string } => Boolean(link)),
  }));

  return (
    <RamadanPage
      ramadanStartDate={ramadan?.date ?? null}
      ramadanStartConfidence={ramadan?.confidence ?? null}
      seasonRows={seasonRows}
      seasonError={!catalogue.ok}
    />
  );
}
