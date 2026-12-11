import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { QuranCatalogPage } from "@/features/quran/components/quran-catalog-page";
import { MushafJumpToPage } from "@/features/quran/components/mushaf-jump-to-page";
import { MushafContinueReading } from "@/features/quran/components/mushaf-continue-reading";
import { MUSHAF_TOTAL_PAGES, readMushafHizbs, readMushafIndex } from "@/lib/content/mushaf";
import { pageMetadata } from "@/lib/site";

export const dynamic = "force-static";
export const revalidate = false;


export const metadata: Metadata = pageMetadata({
  title: "المصحف الشريف",
  description:
    "المصحف الشريف كاملًا: 114 سورة و6236 آية، مع تصفح السور والتفسير والتلاوات.",
  path: "/mushaf",
});

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const arabicNumber = (value: number) =>
  String(value).split("").map((digit) => AR_DIGITS[Number(digit)] ?? digit).join("");

export default async function MushafPage() {
  const index = await readMushafIndex();
  const juzStarts = new Map<number, number>();
  for (const entry of index.pages) {
    if (entry.juz && !juzStarts.has(entry.juz)) juzStarts.set(entry.juz, entry.p);
  }
  const ajza = [...juzStarts.entries()].sort((a, b) => a[0] - b[0]);
  const ahzab = await readMushafHizbs();

  return (
    <main dir="rtl" className="min-h-screen">
      <section className="border-b border-brand-gold/20 bg-[radial-gradient(circle_at_50%_-20%,rgba(199,168,107,0.22),transparent_60%)] py-10">
        <div className="mx-auto max-w-5xl space-y-4 px-4 text-center">
          <p className="text-sm tracking-[0.25em] text-brand-gold/70">المصحف الشريف</p>
          <h1 className="font-arabic text-4xl font-bold text-brand-gold md:text-5xl">
            ﴿ كِتَابٌ أَنزَلْنَاهُ إِلَيْكَ مُبَارَكٌ ﴾
          </h1>
          <p className="mx-auto max-w-2xl leading-8 text-brand-cream/70">
            اقرأ كتاب الله كاملًا من نسخة القرآن المحلية المحفوظة ضمن مستودع ذِكرٌ، وتصفح السور والآيات بتصميم هادئ قريب من صفحات المصحف، مع إمكانية الانتقال إلى التفسير والتلاوة.
          </p>
          <div className="flex flex-wrap justify-center gap-3 text-sm">
            <span className="rounded-full border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-brand-gold">114 سورة</span>
            <span className="rounded-full border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-brand-gold">6236 آية</span>
            <Link
              href="/quran"
              className="rounded-full border border-brand-cream/15 px-4 py-2 text-brand-cream/70 transition-colors hover:border-brand-gold/40 hover:text-brand-gold"
            >
              واجهة السور والتلاوة
            </Link>
            <Link
              href="/search"
              className="rounded-full border border-brand-cream/15 px-4 py-2 text-brand-cream/70 transition-colors hover:border-brand-gold/40 hover:text-brand-gold"
            >
              ابحث في نص المصحف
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
            <h2 className="text-lg font-bold text-brand-gold">الأجزاء</h2>
            <span className="text-xs text-brand-cream/60">اضغط على الجزء عشان تفتح أول صفحة فيه</span>
          </div>
          <div className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-10">
            {ajza.map(([juz, page]) => (
              <Link
                key={juz}
                href={`/mushaf/${page}`}
                title={`الجزء ${arabicNumber(juz)} · صفحة ${arabicNumber(page)}`}
                className="flex min-h-10 items-center justify-center rounded-xl border border-[#0e4b45]/15 bg-[#fbf7ef] text-sm font-bold tabular-nums text-[#0e4b45] transition hover:border-brand-gold hover:bg-brand-gold/10 hover:text-brand-gold"
              >
                {arabicNumber(juz)}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pt-4">
        <div className="rounded-2xl border border-[#0e4b45]/15 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-brand-gold">الأحزاب</h2>
            <span className="text-xs text-brand-cream/60">٦٠ حزبًا، كل حزب يفتح أول صفحة فيه</span>
          </div>
          <div className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-10">
            {ahzab.map(({ hizb, start, end }) => (
              <Link
                key={hizb}
                href={`/mushaf/${start}`}
                title={`الحزب ${arabicNumber(hizb)} · صفحة ${arabicNumber(start)} إلى ${arabicNumber(end)}`}
                className="flex min-h-10 items-center justify-center rounded-xl border border-[#0e4b45]/15 bg-[#fbf7ef] text-sm font-bold tabular-nums text-[#0e4b45] transition hover:border-brand-gold hover:bg-brand-gold/10 hover:text-brand-gold"
              >
                {arabicNumber(hizb)}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <QuranCatalogPage showHeader={false} />

      <p className="mx-auto max-w-5xl px-4 pb-10 text-center text-xs leading-6 text-brand-cream/45">
        نص القرآن الكريم محفوظ محليًا ضمن المستودع مع إبقاء بيانات المصدر والترخيص. لا يُعد هذا بديلًا عن المراجعة بالمصحف المطبوع. للمراجعة والتدبر، يُرجى الرجوع إلى المصحف المطبوع وأهل الاختصاص.
        <br />
        التلاوات تُبث من سيرفرات mp3quran.net وتُحفظ على جهازك للاستخدام الشخصي غير التجاري، ولا نستضيف أي ملف صوتي على خوادمنا. وتلاوات everyayah.com للبث فقط دون حفظ، لأن الموقع لا ينشر شروطًا تسمح بالتنزيل.
      </p>
    </main>
  );
}
