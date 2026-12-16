import type { Metadata } from "next";
import Image from "next/image";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import {
  ExternalLink,
  BookOpen,
  MoonStar,
  Clock3,
  BookMarked,
  Shield,
  Video,
  Newspaper,
  Users,
  FileText,
  Code2,
  Palette,
} from "lucide-react";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { pageMetadata } from "@/lib/site";
import { getProphets } from "@/features/prophets/services/prophets";
import { getBattles } from "@/features/battles/services/battles";
import { getConquests } from "@/features/conquests/services/conquests";
import { getDuas } from "@/features/dua/services/dua";
import { getRequestLocale } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

// Fully static: prerendered at build time and served straight from the deployed
// assets. An ISR page (revalidate > 0) needs a writable cache at runtime, and on
// the free plan the KV write quota is 1,000 a day, so an ISR page silently falls
// back to rendering on the Worker for every request.
export const dynamic = "force-static";
export const revalidate = false;

/**
 * The about page is our own copy, so it is declared in both languages. On /en it used to
 * render the Arabic page in full: hero, mission, founder, features, vision.
 */
const copy = {
  ar: {
    metaTitle: "عن منصة ذِكرٌ",
    metaDescription:
      "تعرّف على رسالة منصة ذِكرٌ ورؤيتها وفريقها في تقديم أفضل تجربة روحانية رقمية إسلامية.",
    heroTitle: "عن منصة",
    heroBrand: "ذِكرٌ",
    heroBody:
      "منصة روحانية رقمية عربية تجمع القرآن والحديث والقصص والعلم في تجربة حديثة وسهلة الوصول — للفرد والأسرة والناشئة.",
    ctaQuran: "تصفّح القرآن",
    ctaProphets: "قصص الأنبياء",
    statLabels: ["نبيًا في الفهرس", "سجلًا تاريخيًا في المكتبة", "آية في المصحف المحلي", "دعاءً متاحًا في الكتالوج"],
    missionTitle: "رسالتنا",
    missionParagraphs: [
      "نؤمن بأن الوصول إلى المعرفة الإسلامية الموثوقة حق لكل مسلم في كل مكان. نبني منصة تجمع أفضل ما أُنتج من محتوى إسلامي وتقدّمه بتجربة رقمية عصرية تناسب المسلم المعاصر في زمن الشاشات والإنترنت.",
      "هدفنا ليس فقط توفير المعلومة، بل بناء رفيق روحاني يومي يساعدك على التذكر والتدبر والنمو في إيمانك.",
    ],
    verseCaption: "سورة الذاريات — الآية 55",
    founderEyebrow: "عن المؤسس",
    founderName: "محمد علاء",
    founderBody:
      "أُسست منصة ذِكرٌ على يد محمد علاء بهدف تقديم مكتبة إسلامية رقمية عربية تجمع القرآن الكريم والحديث والسيرة والقصص النافعة في مكان واحد، مع عناية خاصة بسهولة الاستخدام ووضوح المصادر واحترام خصوصية الزائر.",
    founderNote:
      "المحتوى التحريري التعليمي في المنصة يُراجع ويُنظم داخليًا، أما النصوص التراثية والبيانات المفتوحة فتُعرض مع الإشارة إلى مصادرها وتراخيصها، لتبقى المنصة مساحة معرفة نافعة ومسؤولة.",
    founderBio:
      "طالب بكلية الأعمال، جامعة الإسكندرية — قسم إدارة الأعمال. أساهم في تطوير ذِكر رغبةً في نشر العلم النافع وخدمة الناس في أمور دينهم ودنياهم.",
    featuresTitle: "ما الذي تقدّمه المنصة؟",
    features: [
      { title: "القرآن الكريم", desc: "تصفّح القرآن بخطوط عربية جميلة مع التفسير والتلاوة من أشهر القراء." },
      { title: "الأذكار والأدعية", desc: "أذكار الصباح والمساء وأدعية المناسبات منظّمة بشكل سهل." },
      { title: "مواقيت الصلاة", desc: "توقيت دقيق لكل صلاة بناء على موقعك الجغرافي." },
      { title: "قصص الأنبياء", desc: "فهرس الأنبياء المذكورين في القرآن مع فصول قصصية وروابط الآيات والمراجع." },
      { title: "الغزوات الإسلامية", desc: "أحداث الغزوات مع التفريق بين النص القرآني والرواية التاريخية والمعلومة التقريبية." },
      { title: "فيديوهات تعليمية", desc: "مقاطع يوتيوب مرتبطة بكل قصة ونبي لمزيد من الفهم." },
      { title: "المقالات", desc: "مقالات تعليمية تحريرية تُعرض مع مصادرها، مع التنبيه إلى أن المقالات العامة لا تستبدل سؤال أهل العلم في الفتوى." },
      { title: "قسم الأطفال", desc: "قصص وألعاب ومحتوى تعليمي مخصص لأبنائنا الصغار." },
    ],
    careTitle: "كيف نعتني بالمحتوى؟",
    careParagraphs: [
      "نبدأ بتحديد نوع المادة: نص منقول، بيانات مفتوحة، شرح تعليمي، أو أداة تفاعلية. ثم نعرض لكل نوع سياقه المناسب بدل خلط الاقتباس بالرأي التحريري. عندما يكون للمادة مصدر واضح نذكره، وعندما تكون الصفحة تجربة تقنية نوضح حدود النتائج وإمكانية اختلافها بحسب الجهاز والموقع والإعدادات.",
      "لا نملأ الصفحات بتكرار أو نصوص مصطنعة لمجرد زيادة عدد الكلمات. القيمة عندنا هي أن يجد الزائر جوابًا واضحًا، رابطًا مفيدًا، وطريقة عملية لاستخدام الميزة مع احترام حقوق المؤلف والخصوصية.",
    ],
    benefitTitle: "كيف تستفيد من ذِكرٌ؟",
    benefitParagraphs: [
      "يمكنك قراءة القرآن والاستماع إليه، تنظيم الأذكار، مراجعة مواقيت الصلاة والقبلة، متابعة القصص والمقالات، أو استخدام القسم المخصص للصغار مع إشراف الأسرة. الحساب اختياري لمعظم القراءة العامة، ويُستخدم فقط عند الحاجة إلى مزامنة المفضلة أو التقدم.",
      "لأفضل تجربة، اختر مدينتك، راجع إعدادات اللغة والصوت، واستخدم صفحة التواصل للإبلاغ عن خطأ مع ذكر الرابط وموضع المشكلة. الآراء التعليمية العامة لا تستبدل الفتوى أو الاستشارة المتخصصة.",
    ],
    teamTitle: "من نحن",
    team: [
      { name: "فريق المحتوى", role: "تحرير وتنظيم المحتوى مع توثيق المصدر وإتاحة التصحيح" },
      { name: "فريق التقنية", role: "تطوير أدوات قراءة ووصول آمنة وسهلة" },
      { name: "فريق التصميم", role: "تجربة عربية واضحة تراعي RTL وإتاحة الاستخدام" },
    ],
    visionTitle: "رؤيتنا المستقبلية",
    visionNowTitle: "متاح الآن وما بعده",
    visionNow: [
      "تطبيق Android — نزّل الإصدار الرسمي المستقر من {{platform}}.",
      "تطبيق iOS — ضمن خطط التطوير القادمة",
      "مزامنة التقدم بين الأجهزة وخطط حفظ مخصصة بالذكاء الاصطناعي",
    ],
    visionFarTitle: "هدفنا البعيد",
    visionFar: [
      "توسيع المحتوى التعليمي بعد مراجعته وتوثيق مصادره",
      "تحسين الوصول ودعم لغات واحتياجات استخدام إضافية تدريجيًا",
      "بناء أدوات تعلم رقمية مسؤولة لا تقدم نفسها بديلًا عن أهل العلم",
    ],
    platformLink: "صفحة التنزيل",
    joinTitle: "انضم إلى مجتمع ذِكرٌ",
    joinBody: "شارك المنصة مع أهلك وأصدقائك لتعمّ الفائدة",
    joinContact: "تواصل معنا",
    joinPlatform: "كيف تستخدم المنصة",
  },
  en: {
    metaTitle: "About ZIKR",
    metaDescription:
      "ZIKR's mission, how it is run, and the people who keep it accurate.",
    heroTitle: "About",
    heroBrand: "ZIKR",
    heroBody:
      "An Arabic digital space that brings the Quran, hadith, stories and learning into one modern, accessible experience, for the individual, the family and young people.",
    ctaQuran: "Read the Quran",
    ctaProphets: "Stories of the prophets",
    statLabels: ["prophets in the index", "historical records in the library", "verses in the local Quran text", "supplications in the catalogue"],
    missionTitle: "Our mission",
    missionParagraphs: [
      "We believe reliable Islamic knowledge should be within reach of every Muslim, wherever they are. We are building one place that gathers the best Islamic content available and presents it in a modern digital experience that fits a Muslim living among screens and the internet.",
      "The aim is not only to supply information, but to be a daily companion that helps you remember, reflect and grow in your faith.",
    ],
    verseCaption: "Surah adh-Dhariyat, verse 55",
    founderEyebrow: "About the founder",
    founderName: "Muhammed Alaa",
    founderBody:
      "ZIKR was founded by Muhammed Alaa to offer an Arabic digital Islamic library that gathers the Quran, hadith, the Prophetic biography and useful stories in one place, with particular care for ease of use, clear sources and respect for the visitor's privacy.",
    founderNote:
      "The teaching and editorial content is reviewed and organised in house, while transmitted texts and open data are shown with their sources and licences, so the platform stays a useful and responsible place to learn.",
    founderBio:
      "A student at the Faculty of Business, Alexandria University, in the business administration department. He works on ZIKR out of a wish to spread useful knowledge and to serve people in their religion and their daily lives.",
    featuresTitle: "What the platform offers",
    features: [
      { title: "The Quran", desc: "Read the Quran in clear Arabic type, with tafsir and recitation from well-known reciters." },
      { title: "Adhkar and supplications", desc: "Morning and evening adhkar, and supplications for occasions, arranged simply." },
      { title: "Prayer times", desc: "Each prayer time calculated from where you are." },
      { title: "Stories of the prophets", desc: "An index of the prophets named in the Quran, with story chapters and links to the verses and references." },
      { title: "The Prophet's battles", desc: "The battles, with the Quranic text, the historical report and approximate detail kept apart." },
      { title: "Teaching videos", desc: "YouTube clips linked to each story and prophet, for a fuller understanding." },
      { title: "Articles", desc: "Editorial teaching articles shown with their sources, with a reminder that a general article does not replace asking people of knowledge for a fatwa." },
      { title: "Kids section", desc: "Stories, games and learning content made for younger children." },
    ],
    careTitle: "How we look after the content",
    careParagraphs: [
      "We start by naming what a piece is: a transmitted text, open data, a teaching explanation, or an interactive tool. Each is then shown in the context that suits it, instead of mixing a quotation with editorial opinion. Where a piece has a clear source we name it, and where a page is a technical tool we say what its results can and cannot do, and that they vary with the device, the location and the settings.",
      "We do not fill pages with repetition or invented text to reach a word count. What matters is that a visitor finds a clear answer, a useful link and a practical way to use the feature, with the author's rights and their privacy respected.",
    ],
    benefitTitle: "How to use ZIKR",
    benefitParagraphs: [
      "You can read the Quran and listen to it, keep your adhkar in order, check prayer times and the qibla, follow the stories and articles, or use the section made for children with the family watching. An account is optional for most public reading, and is used only where favorites or progress need to sync.",
      "For the best experience, choose your city, check the language and audio settings, and use the contact page to report a mistake with the link and where the problem is. General teaching does not replace a fatwa or specialist advice.",
    ],
    teamTitle: "Who we are",
    team: [
      { name: "Content team", role: "Editing and organising content, documenting its source and taking corrections" },
      { name: "Engineering team", role: "Building reading tools and safe, simple access" },
      { name: "Design team", role: "A clear Arabic experience that respects RTL and accessibility" },
    ],
    visionTitle: "Where we are going",
    visionNowTitle: "Available now, and next",
    visionNow: [
      "Android app: download the official stable release from {{platform}}.",
      "iOS app: in the development plans",
      "Progress sync across devices, and AI-assisted memorisation plans",
    ],
    visionFarTitle: "The longer aim",
    visionFar: [
      "Grow the teaching content once it is reviewed and its sources documented",
      "Improve access, and add more languages and accessibility needs gradually",
      "Build responsible learning tools that never present themselves as a substitute for people of knowledge",
    ],
    platformLink: "the download page",
    joinTitle: "Join the ZIKR community",
    joinBody: "Share the platform with your family and friends so the benefit spreads",
    joinContact: "Contact us",
    joinPlatform: "How to use the platform",
  },
} as const satisfies Record<Locale, unknown>;

const FEATURE_ICONS = [BookOpen, MoonStar, Clock3, BookMarked, Shield, Video, Newspaper, Users];
const TEAM_ICONS = [FileText, Code2, Palette];

async function getAboutStats(locale: Locale) {
  const [prophets, battles, conquests, duas] = await Promise.all([
    getProphets(),
    getBattles(),
    getConquests(),
    getDuas(undefined, 100),
  ]);

  const format = (value: number) => value.toLocaleString(locale === "en" ? "en-GB" : "ar-EG");
  const labels = copy[locale].statLabels;
  return [
    { num: format(prophets.length), label: labels[0] },
    { num: format(battles.length + conquests.length), label: labels[1] },
    { num: "6,236", label: labels[2] },
    { num: format(duas.length), label: labels[3] },
  ];
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: "/about",
  });
}

export default async function AboutPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];
  const stats = await getAboutStats(locale);
  const platformLink = (
    <Link href="/platform" className="text-brand-gold underline underline-offset-4">
      {text.platformLink}
    </Link>
  );

  return (
    <main className="min-h-screen" dir={locale === "en" ? "ltr" : "rtl"}>
      <section className="relative py-20 bg-gradient-to-b from-[#071A13] via-[#0A2A1E] to-transparent overflow-hidden">
        <div className="absolute inset-0 opacity-20 pointer-events-none" aria-hidden>
          <div className="absolute top-8 right-16 text-6xl text-brand-gold/30 font-arabic">ذِكرٌ</div>
          <div className="absolute bottom-8 left-16 text-4xl text-brand-gold/20 font-arabic">﴿وَذَكِّرْ﴾</div>
        </div>
        <Container className="max-w-4xl text-center space-y-6 relative z-10">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-brand-gold leading-tight">
            {text.heroTitle} <span className="font-arabic">{text.heroBrand}</span>
          </h1>
          <p className="text-base sm:text-lg leading-8 sm:leading-9 text-brand-cream/80 max-w-2xl mx-auto">{text.heroBody}</p>
          <div className="flex flex-wrap justify-center gap-4 pt-4">
            <Link href="/quran" className="rounded-full border border-brand-gold/40 bg-brand-gold/10 px-6 py-2.5 text-brand-gold hover:bg-brand-gold/20 transition-colors text-sm font-semibold">{text.ctaQuran}</Link>
            <Link href="/prophets" className="rounded-full border border-brand-gold/20 px-6 py-2.5 text-brand-cream/70 hover:text-brand-gold hover:border-brand-gold/40 transition-colors text-sm">{text.ctaProphets}</Link>
          </div>
        </Container>
      </section>

      <Container className="max-w-5xl space-y-16 py-16">
        <section>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl border border-brand-gold/15 bg-black/20 p-6 text-center space-y-2 hover:border-brand-gold/30 transition-colors">
                <p className="text-3xl sm:text-4xl font-bold text-brand-gold">{s.num}</p>
                <p className="text-sm text-brand-cream/55">{s.label}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="grid md:grid-cols-2 gap-8 items-center">
          <div className="space-y-5">
            <h2 className="text-3xl font-bold text-brand-gold">{text.missionTitle}</h2>
            {text.missionParagraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 40)} className="leading-9 text-brand-cream/75">{paragraph}</p>
            ))}
          </div>
          <div className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-8 text-center space-y-4">
            <p className="text-2xl font-arabic leading-loose text-brand-cream" dir="rtl">﴿ وَذَكِّرْ فَإِنَّ الذِّكْرَىٰ تَنفَعُ الْمُؤْمِنِينَ ﴾</p>
            <p className="text-sm text-brand-gold/60">{text.verseCaption}</p>
          </div>
        </section>

        <section className="rounded-2xl border border-brand-gold/25 bg-brand-gold/5 p-8 md:p-10 space-y-5">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {/* The founder portrait, cropped from the reference he chose rather than
                re-generated. The crop is 2:3 so the face and the lantern are both in
                frame at every width: a square avatar would take the lantern out, and
                the lantern is the platform's own symbol as well as his. */}
            <Image
              src="/branding/founder-portrait.jpg"
              alt="محمد علاء"
              width={600}
              height={900}
              sizes="(max-width: 640px) 132px, 192px"
              className="h-[198px] w-[132px] shrink-0 rounded-2xl border border-brand-gold/30 object-cover sm:h-[288px] sm:w-[192px]"
            />
            <div>
              <p className="text-sm text-brand-gold/70 mb-1">{text.founderEyebrow}</p>
              <h2 className="text-3xl font-bold text-brand-gold">{text.founderName}</h2>
            </div>
          </div>
          <p className="leading-9 text-brand-cream/75">{text.founderBody}</p>
          <p className="leading-9 text-brand-cream/65 text-sm">{text.founderNote}</p>
          <div className="flex flex-col gap-3 rounded-xl border border-brand-gold/15 bg-black/20 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-brand-gold">{text.founderName}</p>
              <p className="mt-1 text-sm leading-7 text-brand-cream/65">{text.founderBio}</p>
            </div>
            <Link href="https://www.linkedin.com/in/muhammed-alaa-0169b3385" target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-brand-gold/30 px-4 py-2 text-sm font-semibold text-brand-gold transition-colors hover:bg-brand-gold/10">
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> LinkedIn
            </Link>
            <Link href="/about/founder" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-brand-gold px-4 py-2 text-sm font-bold text-black transition-colors hover:bg-brand-gold/90">
              السيرة والأعمال ←
            </Link>
          </div>
        </section>

        <section className="space-y-8">
          <h2 className="text-3xl font-bold text-brand-gold text-center">{text.featuresTitle}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {text.features.map((feature, index) => {
              const Icon = FEATURE_ICONS[index] ?? BookOpen;
              return (
                <Card key={feature.title} className="group space-y-4 p-5 sm:p-6 transition-colors hover:border-brand-gold/30">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-gold/20 bg-brand-gold/5 text-brand-gold" aria-hidden="true">
                    <Icon className="h-6 w-6" />
                  </span>
                  <h3 className="font-bold text-brand-gold transition-colors group-hover:text-brand-goldSoft">{feature.title}</h3>
                  <p className="text-sm leading-7 text-brand-cream/60">{feature.desc}</p>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="grid gap-6 md:grid-cols-2">
          <Card className="space-y-4 p-7">
            <h2 className="text-2xl font-bold text-brand-gold">{text.careTitle}</h2>
            {text.careParagraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 40)} className="leading-8 text-brand-cream/70">{paragraph}</p>
            ))}
          </Card>
          <Card className="space-y-4 p-7">
            <h2 className="text-2xl font-bold text-brand-gold">{text.benefitTitle}</h2>
            {text.benefitParagraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 40)} className="leading-8 text-brand-cream/70">{paragraph}</p>
            ))}
          </Card>
        </section>

        <section className="space-y-8">
          <h2 className="text-3xl font-bold text-brand-gold text-center">{text.teamTitle}</h2>
          <div className="grid md:grid-cols-3 gap-6">
            {text.team.map((member, index) => {
              const Icon = TEAM_ICONS[index] ?? FileText;
              return (
                <Card key={member.name} className="space-y-4 p-6 text-center">
                  <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-gold/20 bg-brand-gold/5 text-brand-gold" aria-hidden="true">
                    <Icon className="h-7 w-7" />
                  </span>
                  <h3 className="font-bold text-brand-gold">{member.name}</h3>
                  <p className="text-sm leading-7 text-brand-cream/60">{member.role}</p>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-brand-gold/20 bg-gradient-to-br from-black/30 to-brand-emerald/10 p-10 space-y-6">
          <h2 className="text-3xl font-bold text-brand-gold">{text.visionTitle}</h2>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="font-semibold text-brand-cream">{text.visionNowTitle}</h3>
              <ul className="space-y-2 text-sm text-brand-cream/60 list-inside">
                {text.visionNow.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="text-brand-gold mt-0.5" aria-hidden="true">◆</span>
                    <span>
                      {item.includes("{{platform}}")
                        ? item.split("{{platform}}").map((part, index, all) => (
                            <span key={index}>
                              {part}
                              {index < all.length - 1 ? platformLink : null}
                            </span>
                          ))
                        : item}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-3">
              <h3 className="font-semibold text-brand-cream">{text.visionFarTitle}</h3>
              <ul className="space-y-2 text-sm text-brand-cream/60 list-inside">
                {text.visionFar.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="text-brand-gold mt-0.5" aria-hidden="true">◆</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="text-center space-y-4">
          <h2 className="text-2xl font-bold text-brand-gold">{text.joinTitle}</h2>
          <p className="text-brand-cream/60">{text.joinBody}</p>
          <div className="flex flex-wrap justify-center gap-4">
            <Link href="/contact" className="rounded-full bg-brand-gold text-black px-8 py-3 font-bold hover:bg-brand-gold/90 transition-colors">{text.joinContact}</Link>
            <Link href="/platform" className="rounded-full border border-brand-gold/30 px-8 py-3 text-brand-gold hover:bg-brand-gold/10 transition-colors">{text.joinPlatform}</Link>
          </div>
        </section>

      </Container>
    </main>
  );
}
