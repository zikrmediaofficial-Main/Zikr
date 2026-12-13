import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';
import { getDuaCategories, getDuas } from '@/features/dua/services/dua';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { SectionHeader } from '@/components/ui/section-header';
import { Badge } from '@/components/ui/badge';
import { getRequestLocale } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: locale === "en" ? "Islamic Duas" : "الأدعية الإسلامية",
    description: locale === "en"
      ? "A collection of Quranic, Prophetic, and authentic supplications in ZIKR."
      : "مجموعة شاملة من الأدعية القرآنية والنبوية والمأثورة من منصة ذِكر.",
    path: "/dua",
  });
}

// Public content only, and the locale comes from the route tree, so this page is
// prerendered at build and revalidated hourly instead of rendered on every request.
// It was force-dynamic, which cost 43-45 ms of Worker CPU per view.
export const revalidate = 3600;

export default async function DuaPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const [duasData, categoriesData] = await Promise.all([
    getDuas(undefined, 50, locale),
    getDuaCategories(),
  ]);

  const displayDuas = duasData;
  const displayCategories = categoriesData;

  return (
    <Container className="py-12 space-y-10" dir={isEnglish ? "ltr" : "rtl"}>
      {/* Hero */}
      <section className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold text-balance">{isEnglish ? "Islamic Duas" : "الأدعية الإسلامية"}</h1>
        <p className="max-w-2xl mx-auto text-lg leading-8 arabic-muted text-pretty">
          {isEnglish ? "A broad collection of Quranic, Prophetic, and authentic supplications for different occasions." : "مجموعة شاملة من الأدعية القرآنية والنبوية والمأثورة لمختلف المناسبات"}
        </p>
      </section>

      {/* Categories */}
      {displayCategories.length > 0 && (
        <section className="space-y-4">
          <SectionHeader title={isEnglish ? "Dua categories" : "تصنيفات الأدعية"} />
          <div className="flex flex-wrap justify-center gap-3">
            {displayCategories.map((cat) => (
              <span
                key={cat.id}
                className="rounded-full border border-brand-gold/30 px-4 py-1.5 text-sm text-brand-cream/70 hover:border-brand-gold hover:text-brand-gold transition-colors cursor-pointer"
              >
                {isEnglish ? cat.nameEn : cat.nameAr}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Duas List */}
      <section className="space-y-6">
        <SectionHeader
          title={isEnglish ? "Authentic supplications" : "الأدعية المأثورة"}
          subtitle={isEnglish ? `${displayDuas.length} duas` : `${displayDuas.length} دعاء`}
        />

        {/* Same shape as the search grid: a bare grid's implicit track resolves to max-content, so
            one long dua title can size the column past the viewport. grid-cols-1 is
            repeat(1, minmax(0,1fr)) and keeps it bounded. */}
        <div className="grid grid-cols-1 gap-5">
          {displayDuas.map((dua) => (
            <Link
              key={`${dua.id}-${dua.slug}`}
              href={`/dua/${dua.slug}`}
              className="min-w-0"
            >
              <Card className="p-6 space-y-4 hover:border-brand-gold/50 transition-colors cursor-pointer">
                <h3 className="min-w-0 text-xl font-bold text-brand-gold">{isEnglish ? (dua.titleEn || "English translation unavailable.") : dua.titleAr}</h3>
                {/* The chip carries what the reader is about to read: a hadith reference, or the
                    disclosure that this wording is ours rather than transmitted. It sits on its own
                    full-width line before the text for that reason, and because beside the title it
                    had about 140px and wrapped every long reference onto three lines at 320. */}
                <div className="flex">
                  {!isEnglish && dua.sourceAr && (
                    <Badge variant="outline" className="text-xs">
                      {dua.sourceUrl ? (
                        <a href={dua.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                          {dua.sourceAr}
                        </a>
                      ) : dua.sourceAr}
                    </Badge>
                  )}
                </div>
                <p
                  className={`text-brand-cream/90 text-lg leading-loose ${isEnglish ? "" : "font-arabic"}`}
                  dir={isEnglish ? "ltr" : "rtl"}
                >
                  {isEnglish ? (dua.textEn || "English translation unavailable.") : dua.textAr}
                </p>
                {!isEnglish && dua.occasionAr && (
                  <p className="text-sm text-brand-gold/70 border-t border-brand-gold/15 pt-3">
                    <span className="font-semibold">المناسبة: </span>
                    {dua.occasionAr}
                  </p>
                )}
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* Quran verse about dua */}
      <section>
        <Card className="p-8 text-center space-y-4 bg-brand-gold/10 border-brand-gold/30">
          <h3 className="text-xl font-bold text-brand-gold">{isEnglish ? "Virtue of supplication" : "فضل الدعاء"}</h3>
          {/* The verse and the hadith are Arabic by nature, so both languages show the Arabic
              text; only the captions around it follow the page. A reader never sees a note
              about our content source in place of the quotation. */}
          <p className="text-brand-cream/90 font-arabic text-xl leading-loose" dir="rtl">
            &quot;وَقَالَ رَبُّكُمُ ادْعُونِي أَسْتَجِبْ لَكُمْ&quot;
          </p>
          <p className="text-brand-gold/70 text-sm">{isEnglish ? "Surah Ghafir, verse 60" : "سورة غافر - الآية 60"}</p>
          <div className="border-t border-brand-gold/20 pt-4">
            <p className="text-brand-cream/70 text-sm leading-relaxed">
              {isEnglish ? "The Prophet ﷺ said: «الدُّعَاءُ هُوَ الْعِبَادَةُ» — narrated by at-Tirmidhi" : "قال صلى الله عليه وسلم: \"الدُّعَاءُ هُوَ الْعِبَادَةُ\" — رواه الترمذي"}
            </p>
          </div>
        </Card>
      </section>
    </Container>
  );
}
