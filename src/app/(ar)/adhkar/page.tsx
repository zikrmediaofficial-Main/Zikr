import { ContentGuide } from "@/components/content/content-guide";
import { AdhkarPage } from "@/features/adhkar/components/adhkar-page";
import { getRequestLocale } from "@/lib/i18n/server";

/**
 * The two guides under the counters are the site's own editorial copy, so they follow the
 * URL tree like every other server page. They used to be Arabic-only, which put nineteen
 * Arabic lines under the English heading on /en/adhkar. The supplications themselves are
 * a separate matter: they stay Arabic, with a published English translation only where
 * one exists for that exact text.
 */
const GUIDES = {
  ar: [
    {
      title: "دليل الأذكار ومصادرها",
      intro:
        "تجمع هذه الصفحة أذكار الصباح والمساء والنوم والاستيقاظ وما بعد الصلاة في واجهة عدّاد عملية. عبارات الثواب تُعرض عندما تكون مضافة إلى العنصر، مع إحالة المستخدم إلى مصادر الحديث للرجوع والتحقق.",
      items: [
        "يمكنك اختيار الفترة المناسبة ثم الضغط على بطاقة الذكر لاحتساب التكرار حتى العدد المحدد.",
        "العدادات تُحفظ محليًا في المتصفح، ويمكن تصفير عدادات الفترة الحالية في أي وقت.",
        "الأذكار الواردة ليست بديلًا عن الرجوع إلى المصدر عند الحاجة إلى التحقق من اللفظ أو درجة الحديث.",
        "يمكن بناء عادة ثابتة بربط أذكار الصباح ببداية اليوم، وأذكار المساء بنهايته، وأذكار النوم بتهيئة وقت النوم.",
      ],
      links: [
        { label: "القرآن — سورة الأحزاب 41–42", href: "https://quran.com/33/41-42" },
        { label: "صحيح البخاري 6306 — سيد الاستغفار", href: "https://sunnah.com/bukhari:6306" },
        { label: "صحيح البخاري 6405 — سبحان الله وبحمده", href: "https://sunnah.com/bukhari:6405" },
        { label: "صحيح مسلم 591 — الذكر بعد الصلاة", href: "https://sunnah.com/muslim/5/171" },
      ],
      note: "المراجع الخارجية تُستخدم للرجوع والتحقق. لا تعتمد المنصة على نص خارجي وقت التشغيل لعرض العداد نفسه.",
    },
    {
      title: "منهج موسع لفهم الأذكار واستعمالها",
      intro:
        "الأذكار عبادة نصية؛ لذلك يجمع هذا الدليل بين سهولة التطبيق ووضوح المصدر. يعرض العداد العدد الوارد في بطاقة الذكر، لكنه لا يحوّل الذكر إلى اختبار رقمي ولا يقيس الخشوع أو القبول. عند اختلاف الألفاظ أو الأعداد، يُرجع المستخدم إلى الحديث ومصدره بدل جمع صيغ مختلفة في نص واحد.",
      items: [
        "ابدأ بورد قصير ثابت في الصباح، ثم أضف ما تستطيع المحافظة عليه دون انقطاع؛ الاستمرارية المقصودة أهم من فتح قائمة طويلة ثم تركها.",
        "اقرأ النص كاملًا قبل الضغط على العداد، ولا تخلط بين نص الذكر وبين عبارة فضله أو الشرح التحريري المصاحب له.",
        "في الأحاديث، يظهر المرجع والدرجة عندما تكون محفوظة في مكتبة المحتوى؛ لا تُعرض العبارات المشهورة بلا إحالة لمجرد أنها متداولة.",
        "استخدم أذكار ما بعد الصلاة بعد السلام، وأذكار النوم في سياق التهيؤ للنوم، مع ترك مساحة للسكينة وعدم الانشغال بمتابعة الرقم.",
        "إذا وجدت صيغة مختلفة في كتاب أو تطبيق آخر، احتفظ بالصيغة ومصدرها منفصلين؛ التشابه في المعنى لا يثبت اتحاد اللفظ أو العدد.",
        "المحتوى التعليمي هنا للتذكير والتنظيم، ولا يقصد إصدار فتوى أو حصر السنة في القائمة الظاهرة؛ اسأل أهل العلم في المسائل الخاصة.",
      ],
      links: [
        { label: "صحيح البخاري 6306 — سيد الاستغفار", href: "https://sunnah.com/bukhari:6306" },
        { label: "صحيح البخاري 6405 — فضل التسبيح", href: "https://sunnah.com/bukhari:6405" },
        { label: "صحيح مسلم 591 — الاستغفار بعد الصلاة", href: "https://sunnah.com/muslim/5/171" },
        { label: "صحيح مسلم 597 — التسبيح والتحميد والتكبير", href: "https://sunnah.com/muslim:597a" },
        { label: "القرآن — الأحزاب 41–42", href: "https://quran.com/33/41-42" },
      ],
      note: "المراجع روابط رجوع إلى النصوص، أما الشرح والتنظيم في هذه الصفحة فمحتوى تحريري مساعد.",
    },
  ],
  en: [
    {
      title: "A guide to these remembrances and their sources",
      intro:
        "This page gathers the remembrances of morning and evening, of sleep and waking, and after the prayer into one counter you can use. The reward wording appears only where it is attached to the entry, and the reader is pointed at the hadith sources to check it.",
      items: [
        "Choose the period that fits, then tap a card to count repetitions up to the number it states.",
        "The counters are saved in your browser, and the counters for the current period can be reset at any time.",
        "What is on this page does not replace going back to the source when you need to check the wording or the grade of a hadith.",
        "A steady habit helps: tie the morning remembrance to the start of your day, the evening one to its end, and the sleep one to settling for the night.",
      ],
      links: [
        { label: "Quran — Surah Al-Ahzab 41–42", href: "https://quran.com/33/41-42" },
        { label: "Sahih al-Bukhari 6306 — the master supplication for forgiveness", href: "https://sunnah.com/bukhari:6306" },
        { label: "Sahih al-Bukhari 6405 — glory and praise", href: "https://sunnah.com/bukhari:6405" },
        { label: "Sahih Muslim 591 — remembrance after the prayer", href: "https://sunnah.com/muslim/5/171" },
      ],
      note: "The external references are there to check against. The platform does not depend on an outside text at run time to draw the counter itself.",
    },
    {
      title: "How to use them well",
      intro:
        "These are textual acts of worship, so this guide keeps the practice simple and the source visible. The counter shows the number the card states; it does not turn the remembrance into a numeric test, and it does not measure sincerity or acceptance. Where wording or counts differ between reports, the reader is sent back to the hadith and its source instead of several versions being merged into one text.",
      items: [
        "Start with a short portion you can keep every day, then add what you can sustain. Continuity matters more than opening a long list once and leaving it.",
        "Read the whole text before you tap the counter, and keep the remembrance itself apart from the wording about its virtue or the editorial note beside it.",
        "For hadith, the reference and the grade appear where they are recorded in the content library. Well-known phrases are not shown without a reference just because they circulate widely.",
        "Use the after-prayer remembrance after the salam, and the sleep remembrance as you settle for the night, leaving room for calm rather than watching the number.",
        "If you find a different version in another book or app, keep that version and its source separate. A similar meaning does not establish the same wording or the same count.",
        "This material is for reminding and organising. It is not a fatwa, and it does not claim to contain the whole of the Sunnah. Ask people of knowledge about your own case.",
      ],
      links: [
        { label: "Sahih al-Bukhari 6306 — the master supplication for forgiveness", href: "https://sunnah.com/bukhari:6306" },
        { label: "Sahih al-Bukhari 6405 — the virtue of glorifying Allah", href: "https://sunnah.com/bukhari:6405" },
        { label: "Sahih Muslim 591 — seeking forgiveness after the prayer", href: "https://sunnah.com/muslim/5/171" },
        { label: "Sahih Muslim 597 — glorification, praise and takbir", href: "https://sunnah.com/muslim:597a" },
        { label: "Quran — Al-Ahzab 41–42", href: "https://quran.com/33/41-42" },
      ],
      note: "The references are links back to the texts; the explanation and the arrangement on this page are supporting editorial work.",
    },
  ],
} as const;

export default async function Page() {
  const locale = await getRequestLocale();
  const guides = GUIDES[locale];

  return (
    <>
      <AdhkarPage />
      <div className="container mx-auto px-4 pb-12">
        {guides.map((guide) => (
          <div key={guide.title} className={guide === guides[1] ? "mt-8" : undefined}>
            <ContentGuide
              title={guide.title}
              intro={guide.intro}
              items={[...guide.items]}
              links={[...guide.links]}
              note={guide.note}
            />
          </div>
        ))}
      </div>
    </>
  );
}
