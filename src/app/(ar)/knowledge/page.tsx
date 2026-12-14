import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { BookOpen, CheckCircle2, Compass, ExternalLink, FileSearch, ShieldCheck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

/**
 * The knowledge centre is our own copy, in both languages. On /en it used to render the
 * Arabic page in full: eyebrow, heading, principles, method, journeys, questions, footer.
 */
const copy = {
  ar: {
    metaTitle: "مركز المعرفة والمنهجية",
    metaDescription: "دليل عملي لفهم محتوى منصة ذِكر ومصادره وطريقة استخدامه والتحقق منه.",
    eyebrow: "دليل القراءة والتحقق",
    heading: "مركز المعرفة والمنهجية",
    intro:
      "هذا المركز يشرح ماذا ستجد في ذِكر، وكيف نختار المادة التحريرية، وكيف تنتقل من القراءة إلى المصدر ثم إلى التطبيق. الغرض منه أن تحصل على تجربة واضحة يمكن الوثوق بحدودها، لا أن نعدك بإجابة عن كل مسألة.",
    principlesHeading: "مبادئ المحتوى",
    principles: [
      { title: "نبدأ من سؤال القارئ", text: "كل مادة تحريرية في ذِكر يجب أن تجيب عن حاجة واضحة: فهم معنى، الوصول إلى مصدر، أو تحويل المعرفة إلى ممارسة. لا ننشر صفحة لمجرد ملء مساحة أو تكرار عنوان بصيغ مختلفة." },
      { title: "نفصل بين النص والشرح", text: "عند عرض آية أو حديث أو معلومة تاريخية نوضح ما هو نص منقول وما هو شرح تحريري. هذا الفصل يساعد القارئ على الرجوع إلى المصدر وعدم الخلط بين الاقتباس والرأي التعليمي." },
      { title: "نراجع قبل الإتاحة العامة", text: "المادة الناقصة أو التي لا تحتوي على سياق كافٍ أو مراجع قابلة للفتح لا تُعامل كصفحة مكتملة. قد تظهر بعض البيانات داخل أدوات التطبيق، لكنها لا تُقدَّم كإجابة تحريرية نهائية." },
    ],
    methodHeading: "كيف تُبنى المادة التحريرية؟",
    methodParagraphs: [
      "تمر المادة الجيدة بأربع مراحل مترابطة. نحدد أولًا السؤال الذي يريد الزائر الإجابة عنه، ثم نجمع المراجع الأولية أو المؤسسية المناسبة للموضوع. بعد ذلك نكتب شرحًا مستقلًا يضيف سياقًا عمليًا بدل إعادة صياغة العنوان. وأخيرًا نراجع اللغة والروابط ونوضح أي حد أو اختلاف يحتاج إلى تنبيه.",
      "لا يعني وجود رابط أن كل ما في الصفحة اقتباس حرفي من المصدر. المراجع هي نقاط تحقق للقارئ، بينما يبقى الشرح منسوبًا إلى فريق التحرير. وإذا كانت المادة غير مكتملة أو تحتاج مراجعة متخصصة، نؤجل إتاحتها في المسارات العامة بدل تقديمها كحقيقة نهائية.",
    ],
    policyCta: "اقرأ سياسة التحرير",
    helpfulContentCta: "إرشادات المحتوى المفيد",
    journeysEyebrow: "اقتراحات عملية",
    journeysHeading: "اختر مسارًا يناسب هدفك",
    journeys: [
      { title: "قراءة متدرجة في القرآن", text: "ابدأ من المصحف، ثم افتح التفسير أو صفحة السورة، وبعدها دوّن ما تريد مراجعته في الورد أو المفضلة.", href: "/quran", label: "افتح القرآن" },
      { title: "فهم القصة من مصدرها", text: "اقرأ القصة كاملة، راجع إحالاتها الأصلية، ثم استخدم المقالات المرتبطة لفهم الدروس دون اقتطاع العبرة من سياقها.", href: "/stories", label: "اذهب إلى القصص" },
      { title: "ممارسة يومية قابلة للاستمرار", text: "اختر أذكارًا أو دعاءً مناسبًا لوقتك، واستخدم التذكير باعتدال. الهدف هو الاستمرار والفهم، لا جمع أكبر عدد من العناصر.", href: "/adhkar", label: "افتح الأذكار" },
    ],
    faqHeading: "أسئلة عن جودة المحتوى",
    faqs: [
      ["هل كثرة الكلمات وحدها تجعل الصفحة جيدة؟", "لا. القيمة تتعلق بوضوح الإجابة، أصالتها، سياقها، وسهولة التحقق منها. لذلك نفضّل مادة مركزة موثقة على نص طويل مكرر."],
      ["كيف أبلغ عن خطأ في نص أو مصدر؟", "استخدم صفحة التواصل وأرسل رابط الصفحة وموضع الخطأ كما يظهر لك. البلاغ المحدد يساعد فريق المراجعة على الوصول إلى المشكلة وتصحيحها بسرعة."],
      ["هل المقالات فتوى أو استشارة شخصية؟", "لا. المقالات مواد تعليمية عامة. المسائل الخاصة أو المختلف فيها تحتاج سؤال أهل العلم الموثوقين مع عرض تفاصيل الحالة كاملة."],
    ],
    footerBefore: "لمراجعة سياسة الخصوصية أو إرسال تصحيح، انتقل إلى",
    footerPrivacy: "الخصوصية",
    footerOr: "أو",
    footerContact: "التواصل",
    footerAfter: ". هذه الصفحة تعريفية ولا تستبدل الرجوع إلى النصوص الأصلية أو سؤال أهل العلم.",
  },
  en: {
    metaTitle: "Knowledge Centre",
    metaDescription: "A practical guide to ZIKR's content, its sources, and how to use and check it.",
    eyebrow: "A guide to reading and checking",
    heading: "Knowledge centre",
    intro:
      "This centre explains what you will find on ZIKR, how we choose editorial material, and how you move from reading to the source and then to practice. Its purpose is a clear experience whose limits you can trust, not a promise to answer every question.",
    principlesHeading: "Principles of the content",
    principles: [
      { title: "We start from the reader's question", text: "Every piece of editorial material on ZIKR has to answer a clear need: understanding a meaning, reaching a source, or turning knowledge into practice. We do not publish a page just to fill space or repeat a heading in different words." },
      { title: "We keep the text apart from the explanation", text: "When a verse, a hadith or a historical report is shown, we say what is transmitted text and what is editorial explanation. That separation helps a reader go back to the source and keeps a quotation from being confused with a teaching opinion." },
      { title: "We review before public availability", text: "Material that is unfinished, or that carries too little context or no references you can open, is not treated as a complete page. Some data may appear inside the app's tools, but it is not presented as a finished editorial answer." },
    ],
    methodHeading: "How the editorial material is built",
    methodParagraphs: [
      "Good material passes through four connected stages. First we name the question a visitor wants answered, then we gather the primary or institutional references that fit the subject. Then we write an independent explanation that adds practical context instead of restating the heading. Finally we review the language and the links, and we say where a limit or a difference needs flagging.",
      "A link does not mean the whole page is a word-for-word quotation from that source. The references are checkpoints for the reader, while the explanation stays attributed to the editorial team. If a piece is unfinished or needs specialist review, we hold it out of the public paths instead of presenting it as a settled fact.",
    ],
    policyCta: "Read the editorial policy",
    helpfulContentCta: "Guidance on helpful content",
    journeysEyebrow: "Practical suggestions",
    journeysHeading: "Choose the path that fits your aim",
    journeys: [
      { title: "Reading the Quran step by step", text: "Start from the mushaf, then open the tafsir or the surah page, then note what you want to come back to in your daily portion or your favorites.", href: "/quran", label: "Open the Quran" },
      { title: "Understanding a story from its source", text: "Read the story in full, check its original references, then use the related articles to understand the lessons without cutting them out of their context.", href: "/stories", label: "Go to the stories" },
      { title: "A daily practice you can keep", text: "Choose adhkar or a supplication that fits your time, and use reminders in moderation. The aim is continuity and understanding, not collecting the largest number of items.", href: "/adhkar", label: "Open the adhkar" },
    ],
    faqHeading: "Questions about the quality of the content",
    faqs: [
      ["Does a lot of words make a page good?", "No. What matters is how clearly the answer is given, whether it is original, whether it has context, and how easy it is to check. That is why we prefer a focused, documented piece over a long repeated text."],
      ["How do I report a mistake in a text or a source?", "Use the contact page and send the page link and where the mistake appears. A specific report is what lets the review team reach the problem and correct it quickly."],
      ["Are the articles a fatwa or personal advice?", "No. The articles are general teaching material. A private or disputed question needs asking people of knowledge you trust, with the details of the case given in full."],
    ],
    footerBefore: "To read the privacy policy or send a correction, go to",
    footerPrivacy: "Privacy",
    footerOr: "or",
    footerContact: "Contact",
    footerAfter: ". This page is an introduction; it does not replace going back to the original texts or asking people of knowledge.",
  },
} as const satisfies Record<Locale, unknown>;

const PRINCIPLE_ICONS = [FileSearch, ShieldCheck, CheckCircle2];

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: "/knowledge",
  });
}

export default async function KnowledgePage() {
  const locale = await getRequestLocale();
  const text = copy[locale];
  const arrow = locale === "en" ? "→" : "←";

  return (
    <main className="min-h-screen bg-brand-emeraldDeep text-brand-cream" dir={locale === "en" ? "ltr" : "rtl"}>
      <Container className="space-y-14 py-12 sm:py-16">
        <header className="mx-auto max-w-4xl space-y-5 text-center">
          <p className="text-sm font-semibold tracking-[0.18em] text-brand-gold/70">{text.eyebrow}</p>
          <h1 className="text-4xl font-bold leading-tight text-brand-gold sm:text-5xl">{text.heading}</h1>
          <p className="text-lg leading-9 text-brand-cream/75">{text.intro}</p>
        </header>

        <section className="grid gap-5 md:grid-cols-3" aria-labelledby="principles-heading">
          <h2 id="principles-heading" className="sr-only">{text.principlesHeading}</h2>
          {text.principles.map(({ title, text: body }, index) => {
            const Icon = PRINCIPLE_ICONS[index] ?? FileSearch;
            return (
              <Card key={title} className="space-y-4 border-brand-gold/15 bg-black/20 p-7">
                <Icon className="h-8 w-8 text-brand-gold" aria-hidden="true" />
                <h3 className="text-xl font-bold text-brand-gold">{title}</h3>
                <p className="leading-8 text-brand-cream/70">{body}</p>
              </Card>
            );
          })}
        </section>

        <section className="rounded-3xl border border-brand-gold/20 bg-brand-gold/5 p-7 sm:p-10" aria-labelledby="method-heading">
          <div className="flex items-start gap-4">
            <BookOpen className="mt-1 h-8 w-8 shrink-0 text-brand-gold" aria-hidden="true" />
            <div className="space-y-5">
              <h2 id="method-heading" className="text-3xl font-bold text-brand-gold">{text.methodHeading}</h2>
              {text.methodParagraphs.map((paragraph) => (
                <p key={paragraph.slice(0, 40)} className="leading-9 text-brand-cream/75">{paragraph}</p>
              ))}
              <div className="flex flex-wrap gap-3 pt-2">
                <Link href="/editorial-policy" className="rounded-xl bg-brand-gold px-5 py-3 font-bold text-brand-emeraldDeep transition hover:bg-brand-goldSoft">{text.policyCta}</Link>
                <a href="https://developers.google.com/search/docs/fundamentals/creating-helpful-content" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-brand-gold/25 px-5 py-3 text-brand-cream/80 transition hover:border-brand-gold hover:text-brand-gold">
                  {text.helpfulContentCta} <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-6" aria-labelledby="journeys-heading">
          <div>
            <p className="text-sm text-brand-gold/65">{text.journeysEyebrow}</p>
            <h2 id="journeys-heading" className="mt-2 text-3xl font-bold text-brand-gold">{text.journeysHeading}</h2>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {text.journeys.map((journey) => (
              <Card key={journey.href} className="flex flex-col gap-4 border-brand-gold/15 bg-black/15 p-6">
                <Compass className="h-7 w-7 text-brand-gold" aria-hidden="true" />
                <h3 className="text-xl font-bold text-brand-gold">{journey.title}</h3>
                <p className="flex-1 leading-8 text-brand-cream/65">{journey.text}</p>
                <Link href={journey.href} className="text-sm font-bold text-brand-gold hover:text-brand-goldSoft">{journey.label} {arrow}</Link>
              </Card>
            ))}
          </div>
        </section>

        <section className="space-y-6" aria-labelledby="faq-heading">
          <h2 id="faq-heading" className="text-3xl font-bold text-brand-gold">{text.faqHeading}</h2>
          <div className="space-y-4">
            {text.faqs.map(([question, answer]) => (
              <details key={question} className="rounded-2xl border border-brand-gold/15 bg-black/15 p-5">
                <summary className="cursor-pointer text-lg font-bold text-brand-gold">{question}</summary>
                <p className="mt-4 leading-8 text-brand-cream/70">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <footer className="border-t border-brand-gold/15 pt-8 text-center text-sm leading-8 text-brand-cream/55">
          {text.footerBefore} <Link href="/privacy" className="text-brand-gold underline">{text.footerPrivacy}</Link> {text.footerOr} <Link href="/contact" className="text-brand-gold underline">{text.footerContact}</Link>{text.footerAfter}
        </footer>
      </Container>
    </main>
  );
}
