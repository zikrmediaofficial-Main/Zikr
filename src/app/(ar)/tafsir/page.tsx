import { LocaleLink as Link } from "@/components/layout/locale-link";

import { ContentGuide } from "@/components/content/content-guide";
import { juzOrdinal, readJuzIndex, toArabicDigits } from "@/lib/content/tafsir-juz";
import { getTafsirSourcesFromDb } from '@/features/quran/services/quran-server';
import TafsirLibrary from '@/features/quran/components/tafsir-library';
import { pageMetadata } from '@/lib/site';

// Static library index: the tafsir source list changes only with content edits.
export const dynamic = 'force-static';

export const metadata = pageMetadata({
  title: 'تفسير القرآن الكريم',
  description: 'مصادر التفسير المتاحة فعليًا داخل خدمة القرآن في منصة ذِكر.',
  path: '/tafsir',
});

export default async function TafsirPage() {
  const [sources, juzIndex] = await Promise.all([getTafsirSourcesFromDb(), readJuzIndex()]);
  return (
    <>
      <TafsirLibrary sources={sources} />
      <section className="container mx-auto space-y-4 px-4 pb-10">
        <h2 className="text-2xl font-bold text-brand-gold">تفسير جزء بجزء</h2>
        <p className="max-w-2xl text-sm leading-7 arabic-muted">
          كل جزء من الثلاثين بصفحته: الآيات بالرسم العثماني، والتفسير تحت كل آية.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {juzIndex.map((entry) => (
            <Link
              key={entry.juz}
              href={`/tafsir/${entry.juz}`}
              className="rounded-2xl border border-brand-gold/20 p-4 transition-colors hover:border-brand-gold/50"
            >
              <p className="font-bold text-brand-gold">الجزء {juzOrdinal(entry.juz)}</p>
              <p className="mt-1 text-sm leading-7 arabic-muted">
                {entry.surahs.map((surah) => surah.name).join(" و")} · {toArabicDigits(entry.ayahs)} آية
              </p>
            </Link>
          ))}
        </div>
      </section>
      <div className="container mx-auto px-4 pb-12">
        <ContentGuide
          title="كيف نقرأ التفسير؟"
          intro="صفحة التفسير تفصل بين نص القرآن وبين مصادر الشرح والتفسير المتاحة داخل قاعدة المحتوى، حتى يعرف القارئ طبيعة المادة التي يقرأها."
          items={[
            "التفسير شرح لمعاني الآيات وسياقاتها، وليس نصًا قرآنيًا بديلًا عن الآية الأصلية.",
            "المصادر الظاهرة هنا هي المصادر المتاحة فعليًا في قاعدة بيانات ذِكر، وليست قائمة شاملة بكل كتب التفسير.",
            "عند نقل معنى أو حكم من تفسير، راجع اسم المصدر والآية المقصودة قبل الاعتماد عليه في بحث تفصيلي.",
            "يمكن الانتقال من المصحف إلى صفحة الآية ثم إلى التفسير لتقليل الالتباس بين النص القرآني والشرح.",
          ]}
          links={[
            { label: "المصحف", href: "/quran" },
            { label: "مركز المعرفة", href: "/knowledge" },
          ]}
          note="المنصة تعرض المادة التعليمية كما هي محفوظة في قاعدة المحتوى، وتحتاج الأسئلة المتخصصة في التفسير والفقه إلى الرجوع لأهل العلم والمصادر المعتمدة."
        />
      </div>
    </>
  );
}
