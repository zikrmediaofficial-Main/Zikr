import type { Metadata } from "next";
import Image from "next/image";
import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  ExternalLink,
  GraduationCap,
  MapPin,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Video,
} from "lucide-react";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { pageMetadata, siteConfig } from "@/lib/site";
import { serializeJsonLd } from "@/lib/json-ld";
import {
  OFFICIAL_TIKTOK_URL,
  OFFICIAL_YOUTUBE_URL,
} from "@/features/social/services/official-channels";
import { getRequestLocale } from "@/lib/i18n/server";

export const dynamic = "force-static";
export const revalidate = false;

export const metadata: Metadata = pageMetadata({
  title: "عن المؤسس: محمد علاء",
  description:
    "محمد علاء، مؤسس منصة ذِكر ومطوّرها. سيرة مختصرة وأعماله كلها بروابطها: منصة ذِكر وتطبيقها واستوديو الفيديو ونظام المتجر ونقاط البيع.",
  path: "/about/founder",
});

const LINKEDIN_URL = "https://www.linkedin.com/in/muhammed-alaa-0169b3385";

/**
 * The portrait slot. The page is laid out around a square portrait, so the frame below
 * keeps that ratio whether or not the file is there yet: drop the image in
 * public/branding/founder-portrait.jpg (or .webp) and point this at it. Until then the
 * frame shows the monogram on the same surface, at the same size, so nothing reflows
 * when the portrait lands.
 */
const PORTRAIT_SRC: string | null = "/branding/founder-portrait.webp";

type WorkLink = {
  label: { ar: string; en: string };
  href: string;
  external?: boolean;
};

type Shot = {
  src: string;
  width: number;
  height: number;
  label: { ar: string; en: string };
};

type Work = {
  icon: LucideIcon;
  links: WorkLink[];
  featured?: boolean;
  shots?: Shot[];
  ar: {
    title: string;
    kind: string;
    description: string;
    points: string[];
    status?: string;
  };
  en: {
    title: string;
    kind: string;
    description: string;
    points: string[];
    status?: string;
  };
};

const WORKS: Work[] = [
  {
    icon: BookOpen,
    links: [
      {
        label: { ar: "الموقع", en: "Live site" },
        href: "https://zikrmediaofficial.dpdns.org",
        external: true,
      },
      {
        label: { ar: "الكود على GitHub", en: "Source on GitHub" },
        href: "https://github.com/zikrmediaofficial-Main/Zikr",
        external: true,
      },
    ],
    ar: {
      title: "منصة ذِكر",
      kind: "منصة ويب",
      description:
        "منصة إسلامية عربية للقرآن والذكر والتعلّم، بالعربية والإنجليزية، وتعمل بلا إنترنت.",
      points: [
        "مصحف كامل (٦٢٣٦ آية) مع تفسير وتلاوات وبحث شامل.",
        "أذكار وأدعية ومواقيت صلاة وقبلة وحفظ وورد يومي.",
        "قصص الأنبياء والسيرة والغزوات والعلماء والصحابة.",
        "قسم للأطفال فيه قصص وألعاب ومغامرات، ومكتبة صوتية وإذاعة ومقالات.",
      ],
    },
    en: {
      title: "Zikr platform",
      kind: "Web platform",
      description:
        "An Arabic Islamic platform for the Quran, remembrance and learning, in Arabic and English, that also works offline.",
      points: [
        "The full Quran (6,236 verses) with tafsir, recitations and site-wide search.",
        "Adhkar, duas, prayer times, qibla, memorisation plans and a daily wird.",
        "Prophets, seerah, battles, scholars and companions.",
        "A kids section with stories, games and adventures, plus an audio library, radio and articles.",
      ],
    },
  },
  {
    icon: Smartphone,
    links: [
      { label: { ar: "صفحة التنزيل", en: "Download page" }, href: "/platform" },
    ],
    ar: {
      title: "تطبيق ذِكر للأندرويد",
      kind: "تطبيق موبايل",
      description:
        "نسخة كاملة من المنصة على الموبايل، بتحديث من داخل التطبيق وإشعارات صلاة.",
      points: [
        "تحديث من داخل التطبيق دون الرجوع إلى المتجر.",
        "إشعارات الصلاة تعمل على الجهاز.",
        "المحتوى المحفوظ يعمل بلا إنترنت.",
      ],
    },
    en: {
      title: "Zikr for Android",
      kind: "Mobile app",
      description:
        "The whole platform on a phone, with in-app updates and prayer notifications.",
      points: [
        "Updates itself from inside the app instead of sending you back to a store.",
        "Prayer notifications run on the device.",
        "Saved content keeps working without a connection.",
      ],
    },
  },
  {
    icon: Video,
    links: [
      {
        label: { ar: "القناة على يوتيوب", en: "YouTube channel" },
        href: "https://www.youtube.com/@zikrmediaofficial",
        external: true,
      },
      {
        label: { ar: "الفيديوهات على المنصة", en: "Videos on the site" },
        href: "/videos",
      },
    ],
    ar: {
      title: "استوديو الفيديو وقناة ذِكر",
      kind: "إنتاج مرئي",
      description:
        "استوديو داخل المنصة ينتج برامج مرئية من السكربت إلى التعليق الصوتي إلى التركيب والنشر.",
      points: [
        "سكربت مقسّم على إيقاعات، وتعليق صوتي، وتركيب فيديو آلي.",
        "نشر على يوتيوب وفيسبوك مع الوصف والمصادر.",
        "برامج متسلسلة، منها قصص الأنبياء وسلسلة الأطفال.",
      ],
    },
    en: {
      title: "The video studio and Zikr's channel",
      kind: "Video production",
      description:
        "A studio inside the platform that takes a programme from script to narration to render and publish.",
      points: [
        "Scripts split into beats, narration, and an automated render.",
        "Publishing to YouTube and Facebook with the description and sources.",
        "Serialised programmes, including the prophets series and the kids series.",
      ],
    },
  },
  {
    icon: Sparkles,
    links: [],
    ar: {
      title: "قالب المتجر الجاهز",
      kind: "منتج",
      description:
        "نسخة نظيفة من نظام المتجر بلا اسم أو لوجو، كل محل يأخذ نسخته باسمه ولوجوّه ومنتجاته.",
      status: "قيد التجهيز",
      points: [
        "إعداد محل جديد من ملف إعداد واحد.",
        "نسخة مستقلة لكل عميل باستضافته وقاعدة بياناته.",
      ],
    },
    en: {
      title: "The white-label shop template",
      kind: "Product",
      description:
        "A clean copy of the shop system with no name or logo, where each shop takes its own version with its own branding and products.",
      status: "In progress",
      points: [
        "A new shop is set up from a single configuration file.",
        "Each client gets an independent copy with its own hosting and database.",
      ],
    },
  },
  {
    icon: ShoppingBag,
    featured: true,
    links: [
      {
        label: { ar: "زيارة المتجر", en: "Visit the store" },
        href: "https://bartika-jeans.vercel.app",
        external: true,
      },
    ],
    shots: [
      {
        src: "/work/storefront-desktop.webp",
        width: 880,
        height: 550,
        label: { ar: "واجهة المتجر", en: "The storefront" },
      },
      {
        src: "/work/catalog-desktop.webp",
        width: 880,
        height: 550,
        label: { ar: "كتالوج الموديلات", en: "The catalogue" },
      },
      {
        src: "/work/storefront-phone.webp",
        width: 390,
        height: 780,
        label: { ar: "المتجر على الموبايل", en: "The store on a phone" },
      },
      {
        src: "/work/product-phone.webp",
        width: 390,
        height: 780,
        label: { ar: "صفحة الموديل", en: "A product page" },
      },
      {
        src: "/work/pos.webp",
        width: 880,
        height: 495,
        label: { ar: "نقطة البيع والكاشير", en: "Point of sale and cashier" },
      },
      {
        src: "/work/reports.webp",
        width: 880,
        height: 495,
        label: { ar: "إغلاق اليوم والتقارير", en: "Daily close and reports" },
      },
      {
        src: "/work/invoices.webp",
        width: 880,
        height: 495,
        label: { ar: "الفواتير", en: "Invoices" },
      },
      {
        src: "/work/shipping.webp",
        width: 880,
        height: 495,
        label: {
          ar: "الشحن ومناطق التوصيل",
          en: "Shipping and delivery zones",
        },
      },
    ],
    ar: {
      title: "نظام متجر ونقاط بيع",
      kind: "نظام تجاري",
      description:
        "متجر أونلاين ونظام كاشير لمتجر ملابس، من المنتج إلى الفاتورة إلى تقفيل اليوم.",
      points: [
        "واجهة متجر وطلب أونلاين وإدارة مخزون ومقاسات.",
        "كاشير وتقفيل يومي وفواتير ومناطق توصيل.",
        "تطبيق ويندوز للكاشير وتطبيق أندرويد، ونسخ احتياطي مشفّر.",
      ],
    },
    en: {
      title: "Store and point-of-sale system",
      kind: "Retail system",
      description:
        "An online store and a cashier system for a clothing retailer, from the product to the invoice to the end-of-day close.",
      points: [
        "A storefront, online ordering, stock and size management.",
        "A cashier, daily close, invoices and delivery zones.",
        "A Windows cashier app and an Android app, with encrypted backups.",
      ],
    },
  },
];

const COPY = {
  ar: {
    eyebrow: "عن المؤسس",
    name: "محمد علاء",
    monogram: "م ع",
    role: "مؤسس منصة ذِكر ومطوّرها",
    place: "الإسكندرية، مصر",
    intro:
      "أبني منصة ذِكر من أول سطر كود إلى آخر فيديو: الموقع، والتطبيق، والمحتوى، والاستوديو الذي ينتج الفيديو.",
    linkedin: "لينكدإن",
    contact: "تواصل معي",
    about: "عن المنصة",
    bioTitle: "نبذة",
    bio: [
      "بدأت منصة ذِكر لأن المحتوى الإسلامي العربي على الإنترنت إما غني بلا تنظيم، أو منظّم بلا مصدر واضح. الفكرة كانت أن يكون هناك مكان واحد للقرآن والذكر والتعلّم، كل شيء فيه له مصدر، وكل شاشة فيه تُقرأ على الموبايل في نور النهار.",
      "أعمل على المنصة من القرار إلى الكود إلى المحتوى إلى الفيديو. طالب في كلية الأعمال بجامعة الإسكندرية، قسم إدارة الأعمال، وأعمل على ذِكر بالتوازي مع الدراسة.",
    ],
    worksTitle: "الأعمال",
    worksIntro: "ما أبنيه بنفسي، من القرار إلى التنفيذ.",
    principlesTitle: "كيف أعمل",
    principles: [
      {
        title: "المصدر قبل الشكل",
        text: "كل نص منقول يعرض مرجعه، وكل رقم في المنصة مقيس لا مقدَّر.",
      },
      {
        title: "القياس بدل الوعد",
        text: "لا يُنشر شيء قبل رؤيته على الشاشة التي سيُقرأ عليها، بالحجم الحقيقي.",
      },
      {
        title: "أقل خطوات",
        text: "كل شاشة تُقاس بعدد الخطوات التي تفصل الزائر عن الشيء الذي جاء من أجله.",
      },
    ],
    skillsTitle: "المهارات",
    skills: [
      {
        label: "الويب",
        items: ["Next.js", "React", "TypeScript", "Tailwind CSS", "PWA"],
      },
      {
        label: "البنية والخدمات",
        items: [
          "Cloudflare Workers",
          "Supabase",
          "PostgreSQL",
          "Vercel",
          "Cloudinary",
        ],
      },
      { label: "التطبيقات", items: ["Capacitor", "Android"] },
      {
        label: "الوسائط",
        items: ["FFmpeg", "ترجمة ASS", "نشر آلي على يوتيوب وفيسبوك"],
      },
      {
        label: "التصميم العربي",
        items: ["RTL", "إتاحة الاستخدام", "تباين مقيس"],
      },
    ],
    educationTitle: "التعليم",
    educationSchool: "جامعة الإسكندرية، كلية الأعمال",
    educationDetail: "قسم إدارة الأعمال، طالب",
    contactTitle: "للتواصل",
    contactText:
      "لينكدإن أسرع طريقة للوصول إليّ، أو استخدم صفحة التواصل في المنصة.",
    note: "تُحدَّث هذه الصفحة مع كل مشروع جديد.",
  },
  en: {
    eyebrow: "About the founder",
    name: "Mohamed Alaa",
    monogram: "MA",
    role: "Founder and developer of Zikr",
    place: "Alexandria, Egypt",
    intro:
      "I build Zikr from the first line of code to the last video: the site, the app, the content, and the studio that produces the video.",
    linkedin: "LinkedIn",
    contact: "Contact me",
    about: "About Zikr",
    bioTitle: "Short version",
    bio: [
      "I started Zikr because Arabic Islamic content online is either rich and unstructured, or organised with no clear source. The idea was one place for the Quran, remembrance and learning, where everything carries its reference and every screen reads on a phone in daylight.",
      "I work on the platform end to end, from the decision to the code to the content to the video. I study business administration at the Faculty of Business, Alexandria University, and build Zikr alongside my studies.",
    ],
    worksTitle: "Work",
    worksIntro: "What I build myself, from the decision to the result.",
    principlesTitle: "How I work",
    principles: [
      {
        title: "The source before the shape",
        text: "Every quoted text shows its reference, and every number on the platform is measured, not estimated.",
      },
      {
        title: "Measurement over promises",
        text: "Nothing ships before I have seen it on the screen it will be read on, at its real size.",
      },
      {
        title: "The fewest steps",
        text: "Every screen is judged by how many steps stand between the visitor and what they came for.",
      },
    ],
    skillsTitle: "Skills",
    skills: [
      {
        label: "Web",
        items: ["Next.js", "React", "TypeScript", "Tailwind CSS", "PWA"],
      },
      {
        label: "Infrastructure",
        items: [
          "Cloudflare Workers",
          "Supabase",
          "PostgreSQL",
          "Vercel",
          "Cloudinary",
        ],
      },
      { label: "Apps", items: ["Capacitor", "Android"] },
      {
        label: "Media",
        items: [
          "FFmpeg",
          "ASS subtitles",
          "Automated YouTube and Facebook publishing",
        ],
      },
      {
        label: "Arabic design",
        items: ["RTL", "Accessibility", "Measured contrast"],
      },
    ],
    educationTitle: "Education",
    educationSchool: "Alexandria University, Faculty of Business",
    educationDetail: "Business Administration, undergraduate",
    contactTitle: "Get in touch",
    contactText:
      "LinkedIn is the fastest way to reach me, or use the contact page on the site.",
    note: "This page is updated with each new project.",
  },
} as const;

export default async function FounderPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const copy = COPY[isEnglish ? "en" : "ar"];

  return (
    <main className="min-h-screen" dir={isEnglish ? "ltr" : "rtl"}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd({
            "@context": "https://schema.org",
            "@type": "Person",
            name: isEnglish ? "Mohamed Alaa" : "محمد علاء",
            jobTitle: copy.role,
            url: `${siteConfig.url}/about/founder`,
            sameAs: [
              LINKEDIN_URL,
              "https://zikrmediaofficial.dpdns.org",
              OFFICIAL_YOUTUBE_URL,
              OFFICIAL_TIKTOK_URL,
            ],
            worksFor: {
              "@type": "Organization",
              name: "ZIKR",
              url: siteConfig.url,
            },
          }),
        }}
      />

      <section className="border-b border-line bg-paper-sunk/60">
        <Container className="max-w-5xl py-14">
          <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:gap-10">
            <div className="relative aspect-square w-full max-w-[200px] shrink-0 self-start overflow-hidden rounded-3xl border border-line-strong bg-paper-raised sm:mx-0 sm:w-56 sm:max-w-none">
              {PORTRAIT_SRC ? (
                <Image
                  src={PORTRAIT_SRC}
                  alt={copy.name}
                  fill
                  sizes="(max-width: 640px) 240px, 224px"
                  className="object-cover"
                  priority
                />
              ) : (
                <div className="grid h-full w-full place-items-center bg-[radial-gradient(circle_at_30%_15%,rgba(199,168,107,0.28),transparent_62%)]">
                  <span
                    className="text-3xl font-bold text-brand-gold"
                    aria-hidden="true"
                  >
                    {copy.monogram}
                  </span>
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              <p className="text-sm font-semibold text-brand-gold">
                {copy.eyebrow}
              </p>
              <h1 className="text-3xl font-bold text-ink sm:text-4xl md:text-5xl">
                {copy.name}
              </h1>
              <p className="text-lg font-semibold text-ink-soft">{copy.role}</p>
              <p className="flex items-center gap-2 text-sm text-ink-faint">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {copy.place}
              </p>
              <p className="max-w-2xl pt-2 leading-9 text-ink-soft">
                {copy.intro}
              </p>
              <div className="flex flex-wrap gap-3 pt-3">
                <a
                  href={LINKEDIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-emerald px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-emeraldDeep"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  {copy.linkedin}
                </a>
                <Link
                  href="/contact"
                  className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-6 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-brand-emerald/40"
                >
                  {copy.contact}
                </Link>
                <Link
                  href="/about"
                  className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-6 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-brand-emerald/40"
                >
                  {copy.about}
                </Link>
              </div>
            </div>
          </div>
        </Container>
      </section>

      <Container className="max-w-5xl space-y-14 py-14">
        <section className="space-y-4">
          <h2 className="text-2xl font-bold text-ink sm:text-3xl">
            {copy.bioTitle}
          </h2>
          {copy.bio.map(paragraph => (
            <p
              key={paragraph.slice(0, 24)}
              className="max-w-3xl leading-9 text-ink-soft"
            >
              {paragraph}
            </p>
          ))}
        </section>

        <section className="space-y-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-ink sm:text-3xl">
              {copy.worksTitle}
            </h2>
            <p className="text-sm text-ink-faint">{copy.worksIntro}</p>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {WORKS.map(work => {
              const text = isEnglish ? work.en : work.ar;
              const Icon = work.icon;
              return (
                <Card
                  key={text.title}
                  className={`flex h-full flex-col gap-4 border-line bg-paper-raised p-6 ${work.featured ? "md:col-span-2" : ""}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-brand-emerald/20 bg-brand-emerald/5 text-brand-emerald">
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <span className="rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink-faint">
                      {text.kind}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xl font-bold text-ink">{text.title}</h3>
                    <p className="text-sm leading-7 text-ink-soft">
                      {text.description}
                    </p>
                  </div>
                  <ul className="space-y-2">
                    {text.points.map(point => (
                      <li
                        key={point}
                        className="flex items-start gap-2 text-sm leading-7 text-ink-soft"
                      >
                        <span
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-gold"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
                    {work.links.map(link =>
                      link.external ? (
                        <a
                          key={link.href}
                          href={link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line-strong px-4 py-1.5 text-sm font-semibold text-brand-gold transition-colors hover:border-brand-gold/50"
                        >
                          {isEnglish ? link.label.en : link.label.ar}
                          <ExternalLink
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <Link
                          key={link.href}
                          href={link.href}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line-strong px-4 py-1.5 text-sm font-semibold text-brand-gold transition-colors hover:border-brand-gold/50"
                        >
                          {isEnglish ? link.label.en : link.label.ar}
                          <span aria-hidden="true">
                            {isEnglish ? "→" : "←"}
                          </span>
                        </Link>
                      )
                    )}
                    {text.status ? (
                      <span className="rounded-full bg-paper-sunk px-3 py-1 text-xs font-semibold text-ink-faint">
                        {text.status}
                      </span>
                    ) : null}
                  </div>
                  {work.shots ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {work.shots.map(shot => (
                        <figure key={shot.src} className="space-y-1.5">
                          <Image
                            src={shot.src}
                            alt={isEnglish ? shot.label.en : shot.label.ar}
                            width={shot.width}
                            height={shot.height}
                            sizes="(max-width: 640px) 45vw, 220px"
                            className="w-full rounded-xl border border-line object-cover"
                          />
                          <figcaption className="text-xs text-ink-faint">
                            {isEnglish ? shot.label.en : shot.label.ar}
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
        </section>

        <section className="space-y-5">
          <h2 className="text-2xl font-bold text-ink sm:text-3xl">
            {copy.principlesTitle}
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {copy.principles.map(principle => (
              <div
                key={principle.title}
                className="rounded-2xl border border-line bg-paper-raised p-5"
              >
                <p className="text-base font-bold text-ink">
                  {principle.title}
                </p>
                <p className="mt-2 text-sm leading-7 text-ink-soft">
                  {principle.text}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-5">
          <h2 className="text-2xl font-bold text-ink sm:text-3xl">
            {copy.skillsTitle}
          </h2>
          <div className="space-y-4">
            {copy.skills.map(group => (
              <div
                key={group.label}
                className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-6"
              >
                <p className="w-40 shrink-0 text-sm font-bold text-ink">
                  {group.label}
                </p>
                <div className="flex flex-wrap gap-2">
                  {group.items.map(item => (
                    <span
                      key={item}
                      className="rounded-full border border-line bg-paper-sunk/70 px-3 py-1 text-sm text-ink-soft"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-bold text-ink sm:text-3xl">
            {copy.educationTitle}
          </h2>
          <div className="flex items-start gap-4 rounded-2xl border border-line bg-paper-raised p-5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-brand-emerald/20 bg-brand-emerald/5 text-brand-emerald">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-bold text-ink">{copy.educationSchool}</p>
              <p className="mt-1 text-sm text-ink-soft">
                {copy.educationDetail}
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-line bg-paper-sunk/60 p-6 sm:p-8">
          <h2 className="text-2xl font-bold text-ink">{copy.contactTitle}</h2>
          <p className="max-w-2xl text-sm leading-7 text-ink-soft">
            {copy.contactText}
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-emerald px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-emeraldDeep"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {copy.linkedin}
            </a>
            <Link
              href="/contact"
              className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-6 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-brand-emerald/40"
            >
              {copy.contact}
            </Link>
          </div>
          <p className="text-xs text-ink-faint">{copy.note}</p>
        </section>
      </Container>
    </main>
  );
}
