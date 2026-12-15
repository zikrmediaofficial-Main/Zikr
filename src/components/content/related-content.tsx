import { LocaleLink as Link } from "@/components/layout/locale-link";
import {
  getRelatedContent,
  relatedContentHref,
  type RelatedContentType,
} from "@/features/relations/services/related-content";

const TYPE_LABELS: Record<RelatedContentType, { ar: string; en: string }> = {
  article: { ar: "مقال", en: "Article" },
  dua: { ar: "دعاء", en: "Supplication" },
  video: { ar: "فيديو", en: "Video" },
  occasion: { ar: "مناسبة", en: "Occasion" },
};

type RelatedContentProps = {
  type: RelatedContentType;
  slug: string;
  isEnglish: boolean;
  /**
   * Which paper the block sits on. The detail pages moved to the نور light system;
   * the pages still on the old dark shell pass "dark" until they move too.
   */
  tone?: "light" | "dark";
};

const TONE = {
  light: {
    heading: "text-[#8a6828]",
    card: "border-brand-gold/25 bg-white/70 hover:border-brand-gold/50 hover:bg-white",
    cardLabel: "text-brand-emeraldDeep/50",
    cardTitle: "text-brand-emeraldDeep",
    occasionHeading: "text-brand-emeraldDeep/60",
    occasionChip: "border-brand-gold/30 text-[#8a6828] hover:bg-brand-gold/10",
  },
  dark: {
    heading: "text-brand-gold",
    card: "border-brand-gold/15 bg-black/20 hover:border-brand-gold/40 hover:bg-brand-gold/5",
    cardLabel: "text-brand-cream/50",
    cardTitle: "text-brand-cream/90",
    occasionHeading: "text-brand-cream/60",
    occasionChip: "border-brand-gold/25 text-brand-gold hover:bg-brand-gold/10",
  },
} as const;

/**
 * The "related" block for a detail page. Links come from the topic pass, so the block stays
 * empty until content actually shares a subject with something else.
 */
export async function RelatedContent({ type, slug, isEnglish, tone = "dark" }: RelatedContentProps) {
  const links = await getRelatedContent(type, slug, { limit: 10 });
  if (links.length === 0) return null;

  const material = links.filter(link => link.type !== "occasion").slice(0, 6);
  const occasions = links.filter(link => link.type === "occasion").slice(0, 4);
  if (material.length === 0 && occasions.length === 0) return null;

  const skin = TONE[tone];

  return (
    <section className="space-y-4" aria-label={isEnglish ? "Related content" : "محتوى ذو صلة"}>
      {material.length > 0 ? (
        <div className="space-y-3">
          <h2 className={`text-xl font-bold ${skin.heading}`}>
            {isEnglish ? "Related content" : "محتوى ذو صلة"}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {material.map(link => (
              <li key={`${link.type}-${link.slug}`}>
                <Link
                  href={relatedContentHref(link)}
                  className={`block rounded-2xl border p-4 transition ${skin.card}`}
                >
                  <span className={`text-[11px] ${skin.cardLabel}`}>
                    {TYPE_LABELS[link.type][isEnglish ? "en" : "ar"]}
                  </span>
                  {isEnglish && link.titleEn ? (
                    <span className={`mt-1 block text-sm leading-6 ${skin.cardTitle}`}>
                      {link.titleEn}
                    </span>
                  ) : (
                    <span
                      className={`mt-1 block text-sm leading-6 ${skin.cardTitle}`}
                      lang="ar"
                      dir="rtl"
                    >
                      {link.titleAr}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {occasions.length > 0 ? (
        <div className="space-y-2">
          <h3 className={`text-sm font-bold ${skin.occasionHeading}`}>
            {isEnglish ? "Related occasions" : "مناسبات مرتبطة"}
          </h3>
          <ul className="flex flex-wrap gap-2">
            {occasions.map(link => (
              <li key={`occasion-${link.slug}`}>
                <Link
                  href={relatedContentHref(link)}
                  className={`rounded-full border px-3 py-1 text-xs ${skin.occasionChip}`}
                >
                  {isEnglish && link.titleEn ? (
                    <span>{link.titleEn}</span>
                  ) : (
                    <span lang="ar" dir="rtl">
                      {link.titleAr}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
