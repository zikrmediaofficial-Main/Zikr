import type { Metadata } from "next";
import { localizeNumber } from "@/lib/i18n/numerals";
import { LocaleLink as Link } from "@/components/layout/locale-link";

import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import { listQisasStories } from "@/features/qisas/services/qisas-narratives";

// The bundle is read at build time and the page is rendered to a file, so a view costs no
// Worker invocation: the requests a browser makes for it are asset fetches.
// resource-gate: cache force-static the entry index is rendered at build from the bundle
// resource-gate: cost requests=1 bytes=24000
export const dynamic = "force-static";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: locale === "en" ? "Quranic Stories" : "القصص القرآنية | ذِكرٌ",
    description:
      locale === "en"
        ? "Quranic stories in ordered stations, each station carried on its tafsir page and cited to Ibn Kathir or al-Tabari."
        : "قصص القرآن في محطات مرتّبة، كل محطة مسندة إلى صفحة تفسيرها من ابن كثير أو الطبري.",
    path: "/qisas",
  });
}

export default async function QisasPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const stories = await listQisasStories();

  return (
    <main dir={isEnglish ? "ltr" : "rtl"} className="min-h-screen">
      <section className="on-dark bg-gradient-to-b from-[#0A2A1E] via-[#0A2A1E] to-[#071A13] py-16 text-center">
        <Container className="space-y-4">
          <p className="text-sm tracking-widest text-brand-gold/60">
            {isEnglish
              ? `${localizeNumber(stories.length, locale)} entries · ordered stations, each cited`
              : `${localizeNumber(stories.length, locale)} مدخلًا · محطات مرتّبة، كل واحدة بإحالتها`}
          </p>
          <h1 className="text-4xl font-bold text-brand-gold md:text-5xl">
            {isEnglish ? "Quranic Stories" : "القصص القرآنية"}
          </h1>
          <p className="mx-auto max-w-2xl leading-8 text-brand-cream/70">
            {isEnglish
              ? "Each entry is read from the tafsir stored for it, station by station, and every station carries the page it came from. The Arabic text is shown as written."
              : "كل مدخل يُقرأ من التفسير المخزّن له، محطة محطة، وكل محطة تحمل الصفحة التي نُقلت منها. والنص يُعرض عربيًّا كما كُتب."}
          </p>
        </Container>
      </section>

      <Container className="space-y-6 py-12">
        <ol className="grid gap-3 sm:grid-cols-2">
          {stories.map((story) => (
            <li key={story.slug}>
              <Link
                href={`/qisas/${story.slug}`}
                className="flex h-full flex-col gap-2 rounded-2xl border border-brand-gold/25 bg-white p-5 transition hover:border-brand-gold/60"
              >
                <span className="text-sm text-brand-cream/50">
                  {isEnglish
                    ? `${localizeNumber(story.stations.length, locale)} stations`
                    : `${localizeNumber(story.stations.length, locale)} محطة`}
                </span>
                <span className="text-lg font-bold text-brand-gold">{story.title}</span>
                {story.summary ? (
                  <span className="text-sm leading-7 text-brand-cream/70">{story.summary}</span>
                ) : null}
                <span className="mt-auto text-sm text-brand-gold">
                  {isEnglish ? "Read the entry" : "قراءة المدخل"}
                </span>
              </Link>
            </li>
          ))}
        </ol>

        <section className="rounded-2xl border border-brand-cream/10 bg-white p-5 text-sm leading-7 text-brand-cream/60">
          <p className="font-bold text-brand-gold">
            {isEnglish ? "The source and the method" : "المصدر والمنهج"}
          </p>
          <p className="mt-1">
            {isEnglish
              ? "The entries are written on the stored tafsir of Ibn Kathir and al-Tabari. A station with no citation is not written, a disputed reading is shown with its positions, and a report the commentator rejected is named as such instead of being used in the text."
              : "المداخل مكتوبة على التفسير المخزّن لابن كثير والطبري. لا تُكتب محطة بلا إحالة، والخلاف يُعرض بأقواله، والخبر الذي ردّه المفسر يُسمّى كذلك ولا يُستخدم في النثر."}
          </p>
          <p className="mt-2">
            <Link href="/editorial-policy" className="text-brand-gold hover:underline">
              {isEnglish ? "Editorial and sourcing policy" : "سياسة التحرير والمصادر"}
            </Link>
          </p>
        </section>
      </Container>
    </main>
  );
}
