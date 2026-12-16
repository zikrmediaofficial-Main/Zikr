import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { pageMetadata } from "@/lib/site";
import AndroidReleaseCard from "@/components/platform/android-release-card";
import { BookOpen, Clock3, BookMarked, Shield, MoonStar, Users, Search, Brain, UserRound } from "lucide-react";
import { getRequestLocale } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

/**
 * The usage guide is our own copy, so it is declared in both languages. On /en it used to
 * render the Arabic guide in full: headings, every step and every tip.
 */
const copy = {
  ar: {
    metaTitle: "كيف تستخدم منصة ذِكرٌ",
    metaDescription:
      "دليل شامل لكيفية استخدام جميع أقسام منصة ذِكرٌ — القرآن والأذكار والصلاة وقصص الأنبياء والغزوات وأكثر.",
    heading: "دليل استخدام المنصة",
    intro:
      "كل ما تحتاج معرفته للاستفادة الكاملة من منصة ذِكرٌ — من القرآن إلى الغزوات إلى الأطفال وكل شيء بينهما.",
    openSection: "فتح القسم",
    tipLabel: "نصيحة:",
    ctaTitle: "هل تحتاج مساعدة إضافية؟",
    ctaBody: "فريق ذِكرٌ دائماً هنا لمساعدتك",
    ctaContact: "تواصل معنا",
    ctaFaq: "الأسئلة الشائعة",
    sections: [
      {
        id: "quran",
        title: "قسم القرآن الكريم",
        steps: [
          "انتقل إلى قسم القرآن من القائمة الرئيسية.",
          "اختر السورة التي تريد قراءتها من القائمة.",
          "استخدم أزرار الحجم لتكبير الخط أو تصغيره.",
          "اضغط على أيقونة الصوت لسماع التلاوة.",
          "أضف آيات إلى مفضلتك بالضغط على القلب.",
        ],
        tip: "يمكنك تصفّح التفسير بالضغط على أي آية.",
      },
      {
        id: "prayer",
        title: "مواقيت الصلاة",
        steps: [
          "اذهب إلى صفحة مواقيت الصلاة.",
          "اسمح للموقع بالوصول إلى موقعك الجغرافي لأدق النتائج.",
          "أو اكتب اسم مدينتك يدوياً.",
          "ستظهر مواقيت الصلوات الخمس بتوقيت دقيق.",
          "فعّل التنبيهات لتُذكَّر قبل كل صلاة.",
        ],
        tip: "يمكن ضبط طريقة الحساب (MWL، إسنا، أم القرى) من الإعدادات.",
      },
      {
        id: "prophets",
        title: "قصص الأنبياء",
        steps: [
          "اذهب إلى صفحة قصص الأنبياء.",
          "اختر نبياً من القائمة — 25 نبياً مدعومون.",
          "اقرأ القصة كاملة بالتسلسل الزمني.",
          "شاهد فيديو يوتيوب المرفق إن كان متاحاً.",
          "تأمّل الدروس والعبر في نهاية كل قصة.",
        ],
        tip: "القصص مرتبة بالتسلسل الزمني من آدم حتى محمد ﷺ.",
      },
      {
        id: "battles",
        title: "الغزوات الإسلامية",
        steps: [
          "انتقل إلى صفحة الغزوات.",
          "اختر الغزوة التي تريد قراءة تفاصيلها.",
          "ستجد السياق التاريخي والأحداث بالتسلسل.",
          "اطّلع على النصر الإلهي والمعجزات.",
          "اختم بالدروس والعبر المستفادة.",
        ],
        tip: "يمكن مشاهدة فيديو يوتيوب مرفق لكل غزوة.",
      },
      {
        id: "adhkar",
        title: "الأذكار والأدعية",
        steps: [
          "اذهب إلى قسم الأذكار من القائمة.",
          "اختر أذكار الصباح أو المساء أو غيرها.",
          "اضغط على الذكر لتسجيله كمكتمل.",
          "يحتسب لك الموقع عدد التسبيحات.",
          "تابع سلسلة الأيام المتواصلة لتحفيزك.",
        ],
        tip: "تفعيل الإشعارات يذكّرك بأذكار الصباح عند الفجر والمساء عند العصر.",
      },
      {
        id: "kids",
        title: "قسم الأطفال",
        steps: [
          "انتقل إلى قسم الأطفال من القائمة.",
          "اختر الفئة العمرية المناسبة.",
          "استمتع بالقصص والمحتوى المخصص.",
          "شاهد الفيديوهات التعليمية للأطفال.",
        ],
        tip: "المحتوى مصمّم خصيصاً لكل مرحلة عمرية.",
      },
      {
        id: "search",
        title: "البحث الشامل",
        steps: [
          "استخدم أيقونة البحث في الشريط العلوي.",
          "اكتب كلمة أو عبارة أو رقم آية.",
          "تشمل النتائج: آيات، أحاديث، أدعية، مقالات.",
          "فلتر النتائج حسب النوع.",
        ],
        tip: "يمكن البحث بالعربية أو الإنجليزية.",
      },
      {
        id: "memorization",
        title: "قسم الحفظ",
        steps: [
          "اختر خطة حفظ مناسبة لمستواك.",
          "تدرّب يومياً مع أسئلة الاستذكار.",
          "تابع تقدّمك في كل سورة.",
          "احصل على تغذية راجعة فورية.",
        ],
        tip: "الاستمرار يومياً ولو بآية واحدة أفضل من الانقطاع.",
      },
    ],
  },
  en: {
    metaTitle: "How to use ZIKR",
    metaDescription:
      "A guide to every section of ZIKR: the Quran, adhkar, prayer times, the stories of the prophets, the battles, and more.",
    heading: "How to use the platform",
    intro:
      "Everything you need to get the most from ZIKR, from the Quran to the battles to the kids section and everything in between.",
    openSection: "Open section",
    tipLabel: "Tip:",
    ctaTitle: "Need more help?",
    ctaBody: "The ZIKR team is here to help",
    ctaContact: "Contact us",
    ctaFaq: "Frequently asked questions",
    sections: [
      {
        id: "quran",
        title: "The Quran section",
        steps: [
          "Open the Quran section from the main menu.",
          "Choose the surah you want to read.",
          "Use the size buttons to make the text larger or smaller.",
          "Press the audio icon to hear the recitation.",
          "Add a verse to your favorites with the heart.",
        ],
        tip: "You can open the tafsir by tapping any verse.",
      },
      {
        id: "prayer",
        title: "Prayer times",
        steps: [
          "Go to the prayer times page.",
          "Allow location access for the most accurate times.",
          "Or type your city by hand.",
          "The five prayer times appear, calculated for where you are.",
          "Turn on reminders to be reminded before each prayer.",
        ],
        tip: "The calculation method (MWL, ISNA, Umm al-Qura) is set in the settings.",
      },
      {
        id: "prophets",
        title: "Stories of the prophets",
        steps: [
          "Go to the prophets page.",
          "Choose a prophet from the list: 25 are covered.",
          "Read the whole story in chronological order.",
          "Watch the attached YouTube video where there is one.",
          "Finish with the lessons at the end of each story.",
        ],
        tip: "The stories run in chronological order, from Adam to Muhammad (peace be upon him).",
      },
      {
        id: "battles",
        title: "The Prophet's battles",
        steps: [
          "Open the battles page.",
          "Choose the battle you want to read in detail.",
          "You will find the historical context and the events in order.",
          "Read the divine support and the miracles.",
          "Close with the lessons drawn.",
        ],
        tip: "Each battle can carry an attached YouTube video.",
      },
      {
        id: "adhkar",
        title: "Adhkar and supplications",
        steps: [
          "Open the adhkar section from the menu.",
          "Choose the morning or the evening adhkar, or another set.",
          "Tap a dhikr to mark it done.",
          "The site counts your tasbih for you.",
          "Keep the streak going to stay motivated.",
        ],
        tip: "With notifications on, you are reminded of the morning adhkar at dawn and the evening ones in the afternoon.",
      },
      {
        id: "kids",
        title: "Kids section",
        steps: [
          "Open the kids section from the menu.",
          "Choose the age group that fits.",
          "Enjoy the stories and the content made for it.",
          "Watch the teaching videos for children.",
        ],
        tip: "The content is made for each age stage.",
      },
      {
        id: "search",
        title: "Search",
        steps: [
          "Use the search icon in the top bar.",
          "Type a word, a phrase, or a verse number.",
          "Results cover verses, hadith, supplications and articles.",
          "Filter the results by type.",
        ],
        tip: "You can search in Arabic or in English.",
      },
      {
        id: "memorization",
        title: "Memorisation",
        steps: [
          "Choose a memorisation plan that fits your level.",
          "Practise daily with the recall questions.",
          "Follow your progress through each surah.",
          "Get feedback as you go.",
        ],
        tip: "A verse a day without breaking is better than stopping.",
      },
    ],
  },
} as const satisfies Record<Locale, unknown>;

const SECTION_ICONS = [BookOpen, Clock3, BookMarked, Shield, MoonStar, Users, Search, Brain];
const SECTION_HREFS = [
  "/quran",
  "/prayer-times",
  "/prophets",
  "/battles",
  "/adhkar",
  "/kids",
  "/search",
  "/wird/memorization",
];

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: "/platform",
  });
}

const FOUNDER_CARD = {
  ar: {
    title: "صاحب المنصة",
    body: "مَن بنى ذِكر ولماذا، وما يعمل عليه الآن، وأعماله كلها بروابطها.",
    cta: "السيرة والأعمال ←",
  },
  en: {
    title: "The founder",
    body: "Who built Zikr and why, what he is working on now, and his work with links.",
    cta: "Biography and work →",
  },
} as const;

export default async function PlatformPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];
  const founderCard = FOUNDER_CARD[locale];
  const dir = locale === "en" ? "ltr" : "rtl";
  const arrow = locale === "en" ? "→" : "←";

  return (
    <main className="min-h-screen" dir={dir}>
      {/* Hero */}
      <section className="py-16 bg-gradient-to-b from-[#071A13] to-transparent">
        <Container className="max-w-3xl text-center space-y-5">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-brand-gold">
            {text.heading}
          </h1>
          <p className="text-lg leading-8 text-brand-cream/70">
            {text.intro}
          </p>
        </Container>
      </section>

      <Container className="max-w-5xl py-12 space-y-8">
        {/* Quick nav */}
        <section className="flex flex-wrap gap-3 justify-center">
          {text.sections.map((section, index) => {
            const Icon = SECTION_ICONS[index] ?? BookOpen;
            return (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-brand-gold/20 px-4 py-2 text-sm text-brand-gold/75 transition-colors hover:border-brand-gold/40 hover:text-brand-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {section.title}
              </a>
            );
          })}
        </section>

        {/* Section cards */}
        <div className="space-y-6">
          {text.sections.map((section, index) => {
            const Icon = SECTION_ICONS[index] ?? BookOpen;
            const href = SECTION_HREFS[index] ?? "/";
            return (
            <Card key={section.id} id={section.id} className="scroll-mt-24 space-y-5 p-5 sm:p-8">
              <div className="flex items-start gap-4">
                <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-brand-gold/20 bg-brand-gold/5 text-brand-gold" aria-hidden="true">
                  <Icon className="h-6 w-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <h2 className="text-2xl font-bold text-brand-gold">
                      {section.title}
                    </h2>
                    <Link
                      href={href}
                      className="text-sm rounded-full border border-brand-gold/30 px-4 py-1.5 text-brand-gold hover:bg-brand-gold/10 transition-colors"
                    >
                      {text.openSection} {arrow}
                    </Link>
                  </div>
                  <div className="mt-4 space-y-2.5">
                    {section.steps.map((step, stepIndex) => (
                      <div key={step} className="flex items-start gap-3">
                        <span className="w-6 h-6 shrink-0 rounded-full bg-brand-gold/10 border border-brand-gold/20 text-xs text-brand-gold flex items-center justify-center font-bold mt-0.5">
                          {stepIndex + 1}
                        </span>
                        <p className="text-sm leading-7 text-brand-cream/70">
                          {step}
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 rounded-xl border border-brand-gold/20 bg-brand-gold/5 px-4 py-3 text-sm text-brand-gold/80">
                    <span className="font-bold">{text.tipLabel}</span> {section.tip}
                  </div>
                </div>
              </div>
            </Card>
            );
          })}
        </div>

        <AndroidReleaseCard />

        {/* Founder */}
        <Card dir={dir} className="space-y-5 p-5 sm:p-8">
          <div className="flex items-start gap-4">
            <span
              className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-brand-gold/20 bg-brand-gold/5 text-brand-gold"
              aria-hidden="true"
            >
              <UserRound className="h-6 w-6" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <h2 className="text-2xl font-bold text-brand-gold">
                  {founderCard.title}
                </h2>
                <Link
                  href="/about/founder"
                  className="text-sm rounded-full border border-brand-gold/30 px-4 py-1.5 text-brand-gold hover:bg-brand-gold/10 transition-colors"
                >
                  {founderCard.cta}
                </Link>
              </div>
              <p className="mt-4 text-sm leading-7 text-brand-cream/70">
                {founderCard.body}
              </p>
            </div>
          </div>
        </Card>

        {/* Support CTA */}
        <section className="rounded-2xl border border-brand-gold/20 bg-gradient-to-br from-black/30 to-brand-emerald/10 p-10 text-center space-y-5">
          <h2 className="text-2xl font-bold text-brand-gold">
            {text.ctaTitle}
          </h2>
          <p className="text-brand-cream/60">{text.ctaBody}</p>
          <div className="flex flex-wrap justify-center gap-4">
            <Link
              href="/contact"
              className="rounded-full bg-brand-gold text-black px-8 py-3 font-bold hover:bg-brand-gold/90 transition-colors"
            >
              {text.ctaContact}
            </Link>
            <Link
              href="/faq"
              className="rounded-full border border-brand-gold/30 px-8 py-3 text-brand-gold hover:bg-brand-gold/10 transition-colors"
            >
              {text.ctaFaq}
            </Link>
          </div>
        </section>
      </Container>
    </main>
  );
}
