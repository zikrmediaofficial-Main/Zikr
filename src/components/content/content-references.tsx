import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from "@/components/ui/card";
import { getRequestLocale } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

export type ContentReference = {
  title_ar: string;
  source_type: "quran" | "hadith" | "history" | "academic" | "editorial";
  url?: string;
  locator_ar?: string;
  locator?: string;
  note_ar?: string;
};

const SOURCE_LABELS: Record<Locale, Record<ContentReference["source_type"], string>> = {
  ar: {
    quran: "القرآن الكريم",
    hadith: "حديث / سنة",
    history: "مصدر تاريخي",
    academic: "دراسة أكاديمية",
    editorial: "تنبيه تحريري",
  },
  en: {
    quran: "The Quran",
    hadith: "Hadith / Sunnah",
    history: "Historical source",
    academic: "Academic study",
    editorial: "Editorial note",
  },
};

/**
 * The frame around the references, in both languages. The references themselves stay as they
 * are stored: a surah name and a verse range are Arabic by nature, and the citation is the
 * citation. What follows the page language is everything we wrote around them.
 */
const copy = {
  ar: {
    heading: "المراجع والمنهجية",
    intro:
      "هذه الروابط تساعد الطالب على الرجوع إلى النص أو المصدر الأصلي. لا تُعرض الروايات التاريخية المختلفة على أنها يقين واحد، ويجب مراجعة النص الكامل وسياقه.",
    openSource: "فتح المصدر",
  },
  en: {
    heading: "References and method",
    intro:
      "These links take the reader back to the original text or source. Different historical reports are not presented as one certainty, and the full text and its context should be read.",
    openSource: "Open the source",
  },
} as const;

function isReference(value: unknown): value is ContentReference {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.title_ar === "string" && typeof item.source_type === "string"
  );
}

/**
 * The references stored on a page, with the stored duplicates collapsed.
 *
 * Every prophet page repeats the same passages many times over: /prophets/musa stores 354
 * rows for 12 distinct references, nuh 90 for 6, ibrahim 136 for 11. The passages themselves
 * are right and every row links to a real passage, so nothing a reader follows is false, but
 * a list of 354 rows where 12 are distinct is unusable, and it buries the two or three
 * references a reader would actually want.
 *
 * The collapse happens here rather than in the stored rows: it fixes all 26 prophet pages at
 * once, it is reversible, and it cannot damage production data. A row is the same row when it
 * carries the same link, the same locator and the same title; two rows that differ in any of
 * those are kept apart, because a different locator is a different passage.
 */
export function getContentReferences(metadata: unknown): ContentReference[] {
  if (!metadata || typeof metadata !== "object") return [];
  const references = (metadata as Record<string, unknown>).references;
  if (!Array.isArray(references)) return [];
  const seen = new Set<string>();
  const unique: ContentReference[] = [];
  for (const reference of references.filter(isReference)) {
    const key = [
      reference.url ?? "",
      reference.locator_ar ?? reference.locator ?? "",
      reference.title_ar,
      reference.note_ar ?? "",
    ].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(reference);
  }
  return unique;
}

export async function ContentReferences({
  references,
}: {
  references: ContentReference[];
}) {
  if (references.length === 0) return null;
  const locale = await getRequestLocale();
  const text = copy[locale];
  const sourceLabels = SOURCE_LABELS[locale];

  return (
    <Card
      className="border-brand-gold/20 bg-brand-gold/5 p-6 space-y-4"
      aria-labelledby="content-references-title"
    >
      <div className="space-y-1">
        <h2
          id="content-references-title"
          className="text-xl font-bold text-brand-gold"
        >
          {text.heading}
        </h2>
        <p className="text-sm leading-7 text-brand-cream/65">
          {text.intro}
        </p>
      </div>
      <ol className="space-y-3 list-decimal list-inside">
        {references.map((reference, index) => (
          <li
            key={`${reference.title_ar}-${index}`}
            className="text-sm leading-7 text-brand-cream/80"
          >
            <span className="font-semibold text-brand-cream">
              {reference.title_ar}
            </span>
            <span className="mx-2 rounded-full border border-brand-gold/20 px-2 py-0.5 text-[11px] text-brand-gold/75">
              {sourceLabels[reference.source_type]}
            </span>
            {(reference.locator_ar ?? reference.locator) && (
              <span className="text-brand-cream/60">
                {" "}
                — {reference.locator_ar ?? reference.locator}
              </span>
            )}
            {reference.note_ar && (
              <span className="block pr-5 text-brand-cream/55">
                {reference.note_ar}
              </span>
            )}
            {reference.url && (
              <Link
                href={reference.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mr-2 text-brand-gold underline decoration-brand-gold/40 underline-offset-4 hover:text-brand-goldSoft"
              >
                {text.openSource}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}
