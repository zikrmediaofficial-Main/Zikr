'use client';

import { useState } from 'react';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { useLanguage } from '@/components/layout/language-provider';
import { ChevronDown } from 'lucide-react';

/**
 * The FAQ is our own copy, declared in both languages. On /en it used to render every
 * question, answer and category heading in Arabic.
 */
const faqs = {
  ar: [
    {
      category: 'عام',
      items: [
        { q: 'هل منصة ذِكرٌ مجانية؟', a: 'نعم، المنصة مجانية بالكامل ولا تتطلب اشتراكاً. بعض المزايا المتقدمة قد تكون حصرية للمسجلين.' },
        { q: 'هل تحتاج إلى إنشاء حساب؟', a: 'يمكنك تصفح معظم المحتوى بدون حساب. الحساب مطلوب لحفظ المفضلة ومتابعة التقدم في الحفظ.' },
        { q: 'هل المنصة متاحة على الجوال؟', a: 'نعم، صُممت الواجهة لتعمل على الشاشات الصغيرة والكبيرة مع دعم الاتجاه العربي. قد تختلف بعض الميزات بحسب المتصفح وإمكانات الجهاز، لذلك نوصي بتحديث المتصفح والسماح بالتخزين الضروري عند استخدام الحساب.' },
        { q: 'ما المتصفحات المدعومة؟', a: 'تعمل المنصة على الإصدارات الحديثة من Chrome وFirefox وSafari وEdge. إذا ظهرت مشكلة، جرّب تحديث المتصفح أو تعطيل الإضافات التي تمنع JavaScript أو الصوت، ثم أرسل تفاصيل المشكلة من صفحة التواصل.' },
        { q: 'كيف أستخدم المنصة بطريقة مفيدة؟', a: 'ابدأ بالقسم الذي تحتاجه: اقرأ وردك من القرآن، استخدم الأذكار مع فهم معناها، راجع مواقيت الصلاة بعد اختيار المدينة وطريقة الحساب، واستفد من المقالات بوصفها مادة تعليمية عامة. لا تعتمد على أي شرح عام في الفتوى أو القرار الشرعي الخاص دون سؤال أهل العلم.' },
        { q: 'كيف أعرف أن الصفحة مناسبة للفهرسة أو المشاركة؟', a: 'الصفحات التحريرية العامة تشرح موضوعها ومصادرها وتاريخ تحديثها. أما صفحات الحساب والإدارة وأدوات البحث والنتائج الشخصية فوظيفتها تفاعلية وقد لا تكون مناسبة للمشاركة العامة. استخدم الرابط الثابت للموضوع بدل مشاركة جلسة أو نتيجة مؤقتة.' },
      ],
    },
    {
      category: 'المحتوى',
      items: [
        { q: 'من أين يأتي المحتوى الديني؟', a: 'نميز بين النصوص المنقولة والشرح التحريري. القرآن والبيانات النصية تُعرض من مصادر رقمية معروفة، والمقالات والقصص التعليمية تُراجع لغويًا وتحريريًا مع توضيح المصدر عند توفره. لا نعتبر المقالات العامة فتوى، ونرحب ببلاغات التصحيح عبر صفحة التواصل.' },
        { q: 'كيف أتعامل مع قصص الأنبياء والغزوات؟', a: 'تقدم الصفحات مادة تعليمية مرتبة مع التفريق قدر الإمكان بين النص القرآني، والرواية التاريخية، والشرح العام. راجع المراجع المرتبطة بالصفحة، ولا تجعل الملخص المختصر بديلًا عن الكتب المحققة أو سؤال المتخصص.' },
        { q: 'هل يمكن ربط فيديوهات يوتيوب بالقصص؟', a: 'نعم، يمكن ربط كل قصة نبي أو غزوة بفيديو من قناة يوتيوب من خلال لوحة الإدارة.' },
        { q: 'كيف أحفظ آخر موضع قراءة؟', a: 'بعد تسجيل الدخول، يتم حفظ آخر آية قرأتها تلقائياً. يمكنك العودة لها من صفحة المفضلة.' },
        { q: 'هل يمكنني تحميل التلاوات الصوتية؟', a: 'تختلف إمكانية الحفظ بحسب المصدر والترخيص والجهاز. استخدم الاستماع من المشغل الرسمي عندما يكون متاحًا، ولا تعِد نشر أي ملف صوتي أو تنزله إلا إذا سمح المصدر بذلك صراحة.' },
      ],
    },
    {
      category: 'مواقيت الصلاة',
      items: [
        { q: 'هل مواقيت الصلاة دقيقة؟', a: 'المواقيت ناتجة عن حسابات فلكية تعتمد على الإحداثيات وطريقة الحساب والمنطقة الزمنية وإعدادات الموقع. قد تختلف دقائق قليلة بين الجهات، لذلك اختر مدينتك وطريقتك المحلية وقارنها بتقويم المسجد أو الجهة الرسمية قبل الاعتماد عليها.' },
        { q: 'ما المنهجيات المتاحة لحساب المواقيت؟', a: 'ندعم: رابطة العالم الإسلامي، إسنا، أم القرى، مصر، وغيرها من الطرق المعتمدة.' },
        { q: 'هل يمكنني ضبط التنبيهات قبل الصلاة؟', a: 'نعم، يمكن ضبط تنبيه قبل كل صلاة بعدة دقائق من إعدادات الصلاة.' },
      ],
    },
    {
      category: 'التقنية والخصوصية',
      items: [
        { q: 'هل تُحفظ بياناتي؟', a: 'نحتفظ فقط بالبيانات الضرورية لتشغيل الخدمة. لا نبيع بياناتك لأي طرف ثالث. راجع سياسة الخصوصية.' },
        { q: 'هل الموقع يعمل بدون إنترنت؟', a: 'يمكن فتح بعض الصفحات والملفات التي سبق حفظها من خلال ميزات الأوفلاين، بينما تحتاج البيانات الحية والحساب والمحتوى الخارجي إلى اتصال. إذا لم يظهر المحتوى المحفوظ، افتح الموقع مرة مع اتصال ثم أعد المحاولة.' },
        { q: 'كيف يمكنني الإبلاغ عن خطأ في المحتوى؟', a: 'تواصل معنا عبر صفحة التواصل مع ذكر القسم والصفحة التي وجدت فيها الخطأ وسنصلحه فوراً.' },
      ],
    },
    {
      category: 'لوحة الإدارة',
      items: [
        { q: 'من يمكنه الوصول للوحة الإدارة؟', a: 'لوحة الإدارة محمية وتتطلب حساباً بصلاحية أدمن. لا يمكن الوصول إليها من المستخدمين العاديين.' },
        { q: 'ماذا يمكنني التحكم فيه من الإدارة؟', a: 'تختلف الصلاحيات بحسب الدور الممنوح للحساب. قد تشمل بعض الأدوار إدارة القصص أو المقالات أو الفيديوهات أو إعدادات محددة، بينما تبقى عمليات المستخدمين والبيانات الحساسة محمية بصلاحيات منفصلة.' },
        { q: 'كيف أربط فيديو يوتيوب بقصة نبي؟', a: 'اذهب إلى /admin/prophets، اختر النبي، أدخل معرّف الفيديو (الجزء بعد ?v= في رابط يوتيوب)، ثم احفظ.' },
      ],
    },
  ],
  en: [
    {
      category: 'General',
      items: [
        { q: 'Is ZIKR free?', a: 'Yes. The platform is completely free and needs no subscription. Some advanced features may be limited to signed-in users.' },
        { q: 'Do I need an account?', a: 'You can browse most of the content without an account. An account is needed to save favorites and to follow your memorisation progress.' },
        { q: 'Does it work on a phone?', a: 'Yes. The interface is built for small and large screens and supports Arabic direction. Some features vary with the browser and the device, so keep the browser up to date and allow the storage the account needs.' },
        { q: 'Which browsers are supported?', a: 'The platform works on current versions of Chrome, Firefox, Safari and Edge. If something goes wrong, update the browser or turn off extensions that block JavaScript or audio, then send the details through the contact page.' },
        { q: 'How do I get the most from the platform?', a: 'Start with the section you need: read your daily portion of the Quran, use the adhkar with an understanding of their meaning, check prayer times after choosing your city and calculation method, and read the articles as general teaching material. Do not rely on any general explanation for a fatwa or a personal religious decision without asking people of knowledge.' },
        { q: 'How do I know whether a page is meant for indexing or sharing?', a: 'Public editorial pages explain their subject, their sources and when they were updated. Account and admin pages, search tools and personal results are interactive, so they may not suit public sharing. Share the permanent link to a topic rather than a session or a temporary result.' },
      ],
    },
    {
      category: 'Content',
      items: [
        { q: 'Where does the religious content come from?', a: 'We keep transmitted texts apart from editorial explanation. The Quran and textual data are shown from known digital sources, and articles and teaching stories are reviewed for language and editing with the source shown where one exists. We do not treat general articles as a fatwa, and we welcome correction reports through the contact page.' },
        { q: 'How should I read the stories of the prophets and the battles?', a: 'The pages present ordered teaching material that separates, as far as possible, the Quranic text, the historical report and general explanation. Read the references linked on the page, and do not treat a short summary as a substitute for checked books or for asking a specialist.' },
        { q: 'Can YouTube videos be linked to stories?', a: 'Yes. Each prophet story or battle can be linked to a video from a YouTube channel from the admin dashboard.' },
        { q: 'How is my last reading position saved?', a: 'Once you are signed in, the last verse you read is saved automatically. You can return to it from the favorites page.' },
        { q: 'Can I download the audio recitations?', a: 'Whether you can save audio depends on the source, its licence and the device. Listen from the official player where one is available, and do not republish or download an audio file unless its source clearly allows it.' },
      ],
    },
    {
      category: 'Prayer times',
      items: [
        { q: 'Are the prayer times accurate?', a: 'The times come from astronomical calculations that depend on your coordinates, the calculation method, the time zone and the site settings. They can differ by a few minutes between authorities, so choose your city and local method and compare with the mosque or the official body before relying on them.' },
        { q: 'Which calculation methods are available?', a: 'We support the Muslim World League, ISNA, Umm al-Qura, Egypt, and other accepted methods.' },
        { q: 'Can I set a reminder before each prayer?', a: 'Yes. You can set a reminder a number of minutes before each prayer in the prayer settings.' },
      ],
    },
    {
      category: 'Technical and privacy',
      items: [
        { q: 'Is my data kept?', a: 'We keep only the data needed to run the service. We do not sell your data to any third party. See the privacy policy.' },
        { q: 'Does the site work offline?', a: 'Some pages and files you have already saved can be opened through the offline features, while live data, your account and outside content need a connection. If saved content does not appear, open the site once with a connection and try again.' },
        { q: 'How do I report a mistake in the content?', a: 'Write to us through the contact page, naming the section and the page where you found it, and we will fix it straight away.' },
      ],
    },
    {
      category: 'Admin',
      items: [
        { q: 'Who can reach the admin dashboard?', a: 'The dashboard is protected and needs an account with the admin role. Ordinary users cannot reach it.' },
        { q: 'What can I manage from the dashboard?', a: 'Permissions depend on the role given to the account. Some roles cover stories, articles, videos or specific settings, while user operations and sensitive data stay protected by separate permissions.' },
        { q: 'How do I link a YouTube video to a prophet story?', a: 'Open /admin/prophets, choose the prophet, enter the video ID (the part after ?v= in the YouTube link), then save.' },
      ],
    },
  ],
} as const;

function FaqItem({ q, a, dir }: { q: string; a: string; dir: 'rtl' | 'ltr' }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-brand-gold/10 last:border-0">
      <button
        onClick={() => setOpen(!open)}
        className={`w-full flex items-center justify-between gap-4 py-4 hover:text-brand-gold transition-colors ${dir === 'rtl' ? 'text-right' : 'text-left'}`}
        dir={dir}
        aria-expanded={open}
      >
        <span className="font-semibold text-brand-cream/90 leading-7">{q}</span>
        <ChevronDown className={`w-5 h-5 text-brand-gold/60 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <p className={`pb-5 text-sm leading-8 text-brand-cream/60 ${dir === 'rtl' ? 'pr-2' : 'pl-2'}`} dir={dir}>{a}</p>
      )}
    </div>
  );
}

export default function FaqPage() {
  const { isEnglish } = useLanguage();
  const dir = isEnglish ? 'ltr' : 'rtl';
  const groups = faqs[isEnglish ? 'en' : 'ar'];

  return (
    <main className="min-h-screen" dir={dir}>
      <section className="py-16 bg-gradient-to-b from-[#071A13] to-transparent">
        <Container className="max-w-3xl text-center space-y-4">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-brand-gold">
            {isEnglish ? 'Frequently asked questions' : 'الأسئلة الشائعة'}
          </h1>
          <p className="text-lg text-brand-cream/70">
            {isEnglish ? 'Answers to the questions we are asked most about ZIKR' : 'إجابات على أكثر الأسئلة شيوعاً حول منصة ذِكرٌ'}
          </p>
        </Container>
      </section>

      <Container className="max-w-3xl py-12 space-y-10">
        {groups.map((group) => (
          <section key={group.category}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-8 h-px bg-brand-gold/30" />
              <h2 className="text-xs font-bold text-brand-gold/60 tracking-widest uppercase">{group.category}</h2>
              <div className="flex-1 h-px bg-brand-gold/10" />
            </div>
            <div className="rounded-2xl border border-brand-gold/15 bg-black/20 px-6">
              {group.items.map((item) => (
                <FaqItem key={item.q} q={item.q} a={item.a} dir={dir} />
              ))}
            </div>
          </section>
        ))}

        <section className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-8 text-center space-y-4">
          <h2 className="text-xl font-bold text-brand-gold">
            {isEnglish ? 'Did not find your answer?' : 'لم تجد إجابتك؟'}
          </h2>
          <p className="text-brand-cream/60 text-sm leading-7">
            {isEnglish
              ? 'Send your question with the name of the page and a description of the problem. Messages are reviewed by the type of request, and reports are what we use to fix links, correct content and improve the site.'
              : 'أرسل سؤالك مع اسم الصفحة ووصف المشكلة. نراجع الرسائل بحسب نوع الطلب، ونستخدم البلاغات لتصحيح الروابط والمحتوى وتحسين تجربة الاستخدام.'}
          </p>
          <Link href="/contact" className="inline-block rounded-full bg-brand-gold text-black px-8 py-3 font-bold hover:bg-brand-gold/90 transition-colors">
            {isEnglish ? 'Contact us directly' : 'تواصل معنا مباشرة'}
          </Link>
        </section>
      </Container>
    </main>
  );
}
