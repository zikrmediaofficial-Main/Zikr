import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { QuranCatalogPage } from "@/features/quran/components/quran-catalog-page";
import { MushafJumpToPage } from "@/features/quran/components/mushaf-jump-to-page";
import { MushafContinueReading } from "@/features/quran/components/mushaf-continue-reading";
import { MUSHAF_TOTAL_PAGES, readMushafHizbs, readMushafIndex } from "@/lib/content/mushaf";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

export const dynamic = "force-static";
export const revalidate = false;

/**
 * The Quran is Arabic by nature, so the scripture stays Arabic and the page speaks the
 * language of the reader around it: an English heading and a one-line description above the
 * text, and the verse that used to be the H1 kept as a verse with its reference, not used as
 * a title an English reader cannot read.
 */
const copy = {
  ar: {
    metaTitle: "المصحف الشريف",
    metaDescription:
      "المصحف الشريف كاملًا: 114 سورة و6236 آية، مع تصفح السور والتفسير والتلاوات.",
    eyebrow: "المصحف الشريف",
    heading: "المصحف الشريف",
    verse: "﴿ كِتَابٌ أَنزَلْنَاهُ إِلَيْكَ مُبَارَكٌ ﴾",
    verseCaption: "سورة ص — الآية 29",
    intro:
      "اقرأ كتاب الله كاملًا من نسخة القرآن المحلية المحفوظة ضمن مستودع ذِكرٌ، وتصفح السور والآيات بتصميم هادئ قريب من صفحات المصحف، مع إمكانية الانتقال إلى التفسير والتلاوة.",
    badges: ["114 سورة", "6236 آية"],
    toSurahs: "واجهة السور والتلاوة",
    toSearch: "ابحث في نص المصحف",
    juzTitle: "الأجزاء",
    juzHint: "اضغط على الجزء عشان تفتح أول صفحة فيه",
    juzLabel: (juz: string, page: string) => `الجزء ${juz} · صفحة ${page}`,
    hizbTitle: "الأحزاب",
    hizbHint: "٦٠ حزبًا، كل حزب يفتح أول صفحة فيه",
    hizbLabel: (hizb: string, start: string, end: string) => `الحزب ${hizb} · صفحة ${start} إلى ${end}`,
    footnote:
      "نص القرآن الكريم محفوظ محليًا ضمن المستودع مع إبقاء بيانات المصدر والترخيص. لا يُعد هذا بديلًا عن المراجعة بالمصحف المطبوع. للمراجعة والتدبر، يُرجى الرجوع إلى المصحف المطبوع وأهل الاختصاص.\nالتلاوات تُبث من سيرفرات mp3quran.net وتُحفظ على جهازك للاستخدام الشخصي غير التجاري، ولا نستضيف أي ملف صوتي على خوادمنا. وتلاوات everyayah.com للبث فقط دون حفظ، لأن الموقع لا ينشر شروطًا تسمح بالتنزيل.",
  },
  en: {
    // The Arabic pair distinguishes المصحف الشريف from القرآن الكريم; the English pair
    // read "The Quran" and "The Holy Quran", which are the same name twice. This page is
    // the book — page by page — so it keeps the transliteration the page's own intro uses.
    metaTitle: "The Mushaf",
    metaDescription:
      "The complete mushaf, page by page: 114 surahs and 6,236 verses, with a jump to any page, tafsir and recitations.",
    eyebrow: "The Mushaf",
    heading: "The Mushaf",
    verse: "﴿ كِتَابٌ أَنزَلْنَاهُ إِلَيْكَ مُبَارَكٌ ﴾",
    verseCaption: "Surah Sad, verse 29",
    intro:
      "Read the whole of the Quran from the local copy kept in the ZIKR repository, browsing surahs and verses in a quiet layout close to a printed mushaf, with a way through to the tafsir and the recitations.",
    badges: ["114 surahs", "6,236 verses"],
    toSurahs: "Surah list and recitations",
    toSearch: "Search the Quran text",
    juzTitle: "Parts (juz)",
    juzHint: "Choose a part to open its first page",
    juzLabel: (juz: string, page: string) => `Part ${juz} · page ${page}`,
    hizbTitle: "Sections (hizb)",
    hizbHint: "60 sections, each one opening its first page",
    hizbLabel: (hizb: string, start: string, end: string) => `Section ${hizb} · pages ${start} to ${end}`,
    footnote:
      "The Quran text is kept locally in the repository, with its source data and licence. It is not a substitute for checking against a printed mushaf. For review and reflection, go back to the printed mushaf and to people qualified in it.\nRecitations stream from mp3quran.net and are saved on your device for personal, non-commercial use; we host no audio file on our own servers. everyayah.com recitations are streamed only and not saved, because that site publishes no terms that allow downloading.",
  },
} as const satisfies Record<Locale, unknown>;

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const arabicNumber = (value: number) =>
  String(value).split("").map((digit) => AR_DIGITS[Number(digit)] ?? digit).join("");

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: "/mushaf",
  });
}

export default async function MushafPage() {
  const index = await readMushafIndex();
  const juzStarts = new Map<number, number>();
  for (const entry of index.pages) {
    if (entry.juz && !juzStarts.has(entry.juz)) juzStarts.set(entry.juz, entry.p);
  }
  const ajza = [...juzStarts.entries()].sort((a, b) => a[0] - b[0]);
  const ahzab = await readMushafHizbs();
  const locale = await getRequestLocale();
  const text = copy[locale];
  const digit = locale === "en" ? (value: number) => String(value) : arabicNumber;

  return (
    <main dir={locale === "en" ? "ltr" : "rtl"} className="min-h-screen">
      <section className="border-b border-brand-gold/20 bg-[radial-gradient(circle_at_50%_-20%,rgba(199,168,107,0.22),transparent_60%)] py-10">
        <div className="mx-auto max-w-5xl space-y-4 px-4 text-center">
          <p className="text-sm tracking-[0.25em] text-brand-gold/70">{text.eyebrow}</p>
          <h1 className="text-4xl font-bold text-brand-gold md:text-5xl">
            {text.heading}
          </h1>
          <p className="font-arabic text-2xl leading-loose text-brand-cream" dir="rtl">{text.verse}</p>
          <p className="text-xs text-brand-gold/60">{text.verseCaption}</p>
          <p className="mx-auto max-w-2xl leading-8 text-brand-cream/70">
            {text.intro}
          </p>
          <div className="flex flex-wrap justify-center gap-3 text-sm">
            {text.badges.map((badge) => (
              <span key={badge} className="rounded-full border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-brand-gold">{badge}</span>
            ))}
            <Link
              href="/quran"
              className="rounded-full border border-brand-cream/15 px-4 py-2 text-brand-cream/70 transition-colors hover:border-brand-gold/40 hover:text-brand-gold"
            >
              {text.toSurahs}
            </Link>
            <Link
              href="/search"
              className="rounded-full border border-brand-cream/15 px-4 py-2 text-brand-cream/70 transition-colors hover:border-brand-gold/40 hover:text-brand-gold"
            >
              {text.toSearch}
            </Link>
          </div>
          <div className="pt-2">
            <MushafJumpToPage totalPages={MUSHAF_TOTAL_PAGES} />
          </div>
        </div>
      </section>

      <MushafContinueReading />

      <section className="mx-auto max-w-5xl px-4 pt-6">
        <div className="rounded-2xl border border-[#0e4b45]/15 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-brand-gold">{text.juzTitle}</h2>
            <span className="text-xs text-brand-cream/60">{text.juzHint}</span>
          </div>
          <div className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-10">
            {ajza.map(([juz, page]) => (
              <Link
                key={juz}
                href={`/mushaf/${page}`}
                title={text.juzLabel(digit(juz), digit(page))}
                className="flex min-h-10 items-center justify-center rounded-xl border border-[#0e4b45]/15 bg-[#fbf7ef] text-sm font-bold tabular-nums text-[#0e4b45] transition hover:border-brand-gold hover:bg-brand-gold/10 hover:text-brand-gold"
              >
                {digit(juz)}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pt-4">
        <div className="rounded-2xl border border-[#0e4b45]/15 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-brand-gold">{text.hizbTitle}</h2>
            <span className="text-xs text-brand-cream/60">{text.hizbHint}</span>
          </div>
          <div className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-10">
            {ahzab.map(({ hizb, start, end }) => (
              <Link
                key={hizb}
                href={`/mushaf/${start}`}
                title={text.hizbLabel(digit(hizb), digit(start), digit(end))}
                className="flex min-h-10 items-center justify-center rounded-xl border border-[#0e4b45]/15 bg-[#fbf7ef] text-sm font-bold tabular-nums text-[#0e4b45] transition hover:border-brand-gold hover:bg-brand-gold/10 hover:text-brand-gold"
              >
                {digit(hizb)}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <QuranCatalogPage showHeader={false} />

      <p className="mx-auto max-w-5xl px-4 pb-10 text-center text-xs leading-6 text-brand-cream/45">
        {text.footnote.split("\n").map((line, lineIndex) => (
          <span key={line.slice(0, 24)}>
            {lineIndex > 0 ? <br /> : null}
            {line}
          </span>
        ))}
      </p>
    </main>
  );
}
