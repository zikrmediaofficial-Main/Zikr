import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { pageMetadata } from "@/lib/site";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { CONTENT_TOPICS, type ContentTopicSlug } from "@/lib/content-topics";
import { getRequestLocale } from "@/lib/i18n/server";

export const revalidate = 3600;

type TopicRoute = { href: string; ar: string; en: string };

/**
 * Where each topic actually lives on the platform. A topic is a way into the
 * sections that carry it, so every card links to real pages rather than to a
 * filtered view that would need its own index.
 */
const TOPIC_ROUTES: Record<ContentTopicSlug, TopicRoute[]> = {
  quran: [
    { href: "/quran", ar: "القرآن الكريم", en: "Quran" },
    { href: "/mushaf", ar: "المصحف", en: "Mushaf" },
    { href: "/reciters", ar: "تلاوات القراء", en: "Recitations" },
  ],
  tafsir: [
    { href: "/tafsir", ar: "التفسير", en: "Tafsir" },
    { href: "/quran", ar: "القرآن الكريم", en: "Quran" },
  ],
  hadith: [
    { href: "/hadith", ar: "الحديث الشريف", en: "Hadith" },
    { href: "/library", ar: "المقالات", en: "Articles" },
  ],
  seerah: [
    { href: "/prophets", ar: "الأنبياء", en: "Prophets" },
    { href: "/stories", ar: "القصص الإسلامية", en: "Stories" },
    { href: "/battles", ar: "الغزوات", en: "Battles" },
  ],
  aqeedah: [
    { href: "/library", ar: "المقالات", en: "Articles" },
    { href: "/scholars", ar: "العلماء", en: "Scholars" },
  ],
  fiqh: [
    { href: "/zakat", ar: "الزكاة", en: "Zakat" },
    { href: "/library", ar: "المقالات", en: "Articles" },
  ],
  dua: [
    { href: "/dua", ar: "الأدعية", en: "Duas" },
    { href: "/adhkar", ar: "الأذكار", en: "Adhkar" },
    { href: "/tasbeeh", ar: "التسبيح", en: "Tasbeeh" },
  ],
  tazkiyah: [
    { href: "/library", ar: "المقالات", en: "Articles" },
    { href: "/wird", ar: "الورد اليومي", en: "Daily Wird" },
    { href: "/spiritual-ai", ar: "الرفيق الروحاني", en: "Spiritual AI" },
  ],
  family: [
    { href: "/library", ar: "المقالات", en: "Articles" },
    { href: "/kids", ar: "عالم الأطفال", en: "Kids World" },
  ],
  knowledge: [
    { href: "/scholars", ar: "العلماء", en: "Scholars" },
    { href: "/wird/memorization", ar: "الحفظ والتسميع", en: "Memorization" },
    { href: "/library", ar: "المقالات", en: "Articles" },
  ],
  hardship: [
    { href: "/dua", ar: "الأدعية", en: "Duas" },
    { href: "/library", ar: "المقالات", en: "Articles" },
  ],
  history: [
    { href: "/battles/conquests", ar: "الفتوحات", en: "Conquests" },
    { href: "/battles", ar: "الغزوات", en: "Battles" },
    { href: "/companions", ar: "الصحابة", en: "Companions" },
  ],
  kids: [
    { href: "/kids", ar: "عالم الأطفال", en: "Kids World" },
    { href: "/kids/games", ar: "الألعاب", en: "Games" },
    { href: "/kids/adventures", ar: "المغامرات", en: "Adventures" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: locale === "en" ? "Topics" : "المواضيع",
    description:
      locale === "en"
        ? "Browse Zikr by subject: Quran, tafsir, hadith, seerah, worship, family, hardship, history and kids, with the sections that carry each one."
        : "تصفح ذِكر حسب الموضوع: القرآن والتفسير والحديث والسيرة والعبادات والأسرة والفرج والتاريخ والأطفال، مع الأقسام التي تحمل كل موضوع.",
    path: "/topics",
  });
}

export default async function TopicsPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";

  return (
    <Container className="py-12 space-y-10" dir={isEnglish ? "ltr" : "rtl"}>
      <section className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold text-balance">
          {isEnglish ? "Topics" : "المواضيع"}
        </h1>
        <p className="max-w-2xl mx-auto text-lg leading-8 arabic-muted text-pretty">
          {isEnglish
            ? "One subject at a time, across every section that carries it. Pick a topic to see where it lives on Zikr."
            : "موضوع واحد في المرة، عبر كل الأقسام التي تحمله. اختر موضوعًا لتعرف أين تجده في ذِكر."}
        </p>
      </section>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {CONTENT_TOPICS.map((topic) => (
          <Card key={topic.slug} className="flex h-full flex-col gap-4 p-5">
            <h2 className="text-xl font-bold text-brand-gold">
              {isEnglish ? topic.labelEn : topic.labelAr}
            </h2>
            <ul className="flex flex-wrap gap-2">
              {(TOPIC_ROUTES[topic.slug] ?? []).map((route) => (
                <li key={route.href}>
                  <Link
                    href={isEnglish ? `/en${route.href}` : route.href}
                    className="inline-flex rounded-full border border-brand-gold/30 px-3 py-1.5 text-sm text-brand-cream/80 hover:border-brand-gold/60 hover:text-brand-gold"
                  >
                    {isEnglish ? route.en : route.ar}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </Container>
  );
}
