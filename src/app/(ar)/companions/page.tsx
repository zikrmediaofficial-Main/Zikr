import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SectionHeader } from "@/components/ui/section-header";
import { companionCategoryLabel } from "@/features/companions/utils/companions";
import { getPublishedCompanions } from "@/features/companions/services/companions";

export const metadata: Metadata = pageMetadata({
  title: "الصحابة رضي الله عنهم",
  description: "سير أصحاب النبي محمد ﷺ المنشورة بعد مراجعتها في منصة ذِكر.",
  path: "/companions",
});

// This route checks publication visibility on every render - `published=eq.true` is in the
// query, not a filter applied afterwards - but the read behind it is cached for the same minute
// this page revalidates on. `force-dynamic` made every request a Worker render plus a Supabase
// read; the crawler that walks this site at 400-500 requests a minute turned that into the bulk of
// its 504s. A minute is the longest an entry pulled for being wrong can stay visible.
export const revalidate = 60;

/**
 * The stored biographies are Arabic. The English tree therefore says so on each card
 * instead of presenting an Arabic paragraph under an English heading: the reader gets an
 * English index, the names in both scripts, and an honest note that the biography itself
 * is only available in Arabic today, with the Arabic text one tap away.
 */
const COPY = {
  ar: {
    title: "الصحابة رضي الله عنهم",
    intro:
      "تراجم ومواقف أصحاب النبي محمد ﷺ مع نبذة المصدر والمراجع التعليمية. هذا فهرس معرفي متدرج يُضاف إليه المحتوى على دفعات مراجعة، ولا يدّعي حصر جميع من ثبتت لهم الصحابة في سجل واحد.",
    emptyTitle: "لا تتوفر تراجم منشورة حاليًا",
    emptyBody: "ستظهر التراجم هنا بعد إضافتها ومراجعتها من فريق المحتوى.",
    count: (count: number, category: string) =>
      category === "أمهات المؤمنين" ? `${count} صحابية` : `${count} صحابي`,
    footnote:
      "للبحث المدرسي: افتح ترجمة الصحابي، ثم اقرأ قسم «المراجع والمنهجية» وارجع إلى النص الأصلي قبل نقل أي رواية أو تاريخ. التلخيص التعليمي ليس بديلًا عن كتب الحديث والسيرة المحققة.",
    verseRef: "سورة التوبة - الآية 100",
  },
  en: {
    title: "The Companions of the Prophet ﷺ",
    intro:
      "Biographies and situations from the lives of the Companions of the Prophet Muhammad ﷺ, with their sources and teaching references. This is a growing index, added to in reviewed batches; it does not claim to list everyone whose companionship is established.",
    emptyTitle: "No published biographies yet",
    emptyBody: "Biographies appear here once the content team has added and reviewed them.",
    count: (count: number, category: string) =>
      category === "The Mothers of the Believers"
        ? `${count} mothers of the believers`
        : count === 1
          ? "1 companion"
          : `${count} companions`,
    footnote:
      "For school work: open a companion's entry, read its sources and method section, and go back to the original text before repeating any report or date. A teaching summary is not a substitute for the checked books of hadith and biography.",
    verseRef: "Surah At-Tawbah, verse 100",
  },
} as const;

export default async function CompanionsPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const copy = isEnglish ? COPY.en : COPY.ar;
  const companions = await getPublishedCompanions();
  const displayCompanions = companions;
  const grouped = displayCompanions.reduce<Record<string, typeof displayCompanions>>(
    (acc, companion) => {
      const category = companionCategoryLabel(companion.category, locale);
      (acc[category] ??= []).push(companion);
      return acc;
    },
    {},
  );

  return (
    <Container className="py-12 space-y-12">
      <section className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold text-balance">
          {copy.title}
        </h1>
        <p className="max-w-3xl mx-auto text-lg leading-8 arabic-muted text-pretty">
          {copy.intro}
        </p>
      </section>

      {displayCompanions.length === 0 ? (
        <Card className="p-8 text-center space-y-3">
          <h2 className="text-xl font-bold text-brand-gold">{copy.emptyTitle}</h2>
          <p className="arabic-muted leading-7">{copy.emptyBody}</p>
        </Card>
      ) : (
        Object.entries(grouped).map(([category, items]) => (
          <section key={category} className="space-y-6">
            <SectionHeader
              title={category}
              subtitle={copy.count(items.length, category)}
            />
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {items.map(companion => {
                const primaryName = isEnglish ? companion.name_en || companion.name_ar : companion.name_ar;
                const secondaryName = isEnglish ? companion.name_ar : companion.name_en;
                return (
                  <Link key={companion.id} href={`/companions/${companion.slug}`}>
                    <Card className="h-full flex flex-col hover:border-brand-gold/50 transition-colors cursor-pointer">
                      <div className="flex items-start gap-4 mb-3">
                        <div className="w-12 h-12 shrink-0 rounded-full bg-gradient-to-br from-brand-gold/20 to-brand-emerald/20 flex items-center justify-center">
                          <span className="text-brand-gold font-bold text-sm font-arabic">
                            {companion.name_ar.charAt(0)}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <h2 className={`text-lg font-bold text-brand-gold leading-snug ${isEnglish ? "" : "font-arabic"}`}>
                            {primaryName}
                          </h2>
                          {companion.title_ar && !isEnglish && (
                            <p className="text-xs text-brand-gold/60 mt-0.5">
                              {companion.title_ar}
                            </p>
                          )}
                          {secondaryName && (
                            <p
                              className={`text-xs text-brand-cream/40 mt-0.5 ${isEnglish ? "font-arabic" : ""}`}
                              dir={isEnglish ? "rtl" : "ltr"}
                            >
                              {secondaryName}
                            </p>
                          )}
                        </div>
                      </div>
                      {isEnglish ? (
                        companion.bio_ar ? (
                          <details className="rounded-xl border border-brand-gold/20 bg-black/10 px-3 py-2">
                            <summary className="cursor-pointer text-xs font-bold text-brand-gold">
                              Biography in Arabic only
                            </summary>
                            <p className="mt-2 text-sm leading-relaxed arabic-muted" dir="rtl">
                              {companion.bio_ar}
                            </p>
                          </details>
                        ) : null
                      ) : (
                        companion.bio_ar && (
                          <p className="text-sm leading-relaxed arabic-muted line-clamp-3 flex-1">
                            {companion.bio_ar}
                          </p>
                        )
                      )}
                      <Badge variant="outline" className="mt-3 self-start text-xs">
                        {category}
                      </Badge>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </section>
        ))
      )}

      <section>
        <Card className="p-8 text-center space-y-4 bg-brand-gold/5 border-brand-gold/20">
          <p className="text-sm leading-7 text-brand-cream/70">{copy.footnote}</p>
          <p
            className="text-2xl font-arabic leading-loose text-brand-cream"
            dir="rtl"
          >
            &quot;وَالسَّابِقُونَ الْأَوَّلُونَ مِنَ الْمُهَاجِرِينَ
            وَالْأَنصَارِ وَالَّذِينَ اتَّبَعُوهُم بِإِحْسَانٍ رَّضِيَ اللَّهُ
            عَنْهُمْ وَرَضُوا عَنْهُ&quot;
          </p>
          <p className="text-brand-gold/70 text-sm">{copy.verseRef}</p>
        </Card>
      </section>
    </Container>
  );
}
