import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

/**
 * Our editorial standards, in both languages. `{{contact}}`, `{{privacy}}` and `{{terms}}`
 * are the inline links; the rest is the same policy in the same order in both languages.
 */
const copy = {
  ar: {
    metaTitle: "معايير التحرير والمصادر",
    metaDescription:
      "منهج منصة ذِكرٌ في اختيار المحتوى الإسلامي، عرض المصادر، تصحيح الأخطاء، والتمييز بين التعليم العام والفتوى.",
    eyebrow: "الشفافية أولاً",
    heading: "معايير التحرير والمصادر",
    intro:
      "نوضح هنا كيف نختار المادة المنشورة في ذِكرٌ، وكيف نفرق بين النص المنقول والشرح التعليمي، وكيف يمكن للزائر الإبلاغ عن خطأ أو مصدر غير دقيق. وكل مصدر نستخدمه وموقفه من الحقوق مذكور في صفحة {{licences}}.",
    contactLabel: "صفحة التواصل",
    privacyLabel: "سياسة الخصوصية",
    termsLabel: "الشروط والأحكام",
    licencesLabel: "المصادر والتراخيص",
    updated: "آخر تحديث: 5 سبتمبر 2026 — منصة ذِكرٌ",
    blocks: [
      {
        title: "ما الذي نقدمه؟",
        paragraphs: [
          "تقدم المنصة أدوات قراءة واستماع وتنظيم للقرآن والأذكار والأدعية والحديث، إلى جانب مقالات تعليمية عامة. نعرض المادة كما هي من مصدرها عندما تكون منقولة، ونفصل بينها وبين الشرح أو الإرشادات العملية التي يكتبها فريق التحرير.",
          "المقالات التعليمية ليست فتاوى شخصية ولا بديلاً عن سؤال أهل العلم. لا ننسب قولاً إلى القرآن أو السنة أو عالم بعينه من دون مصدر يمكن للقارئ الرجوع إليه، ونحذف الادعاءات التي لا نستطيع توثيقها بدلاً من ملء الصفحة بمعلومات غير مؤكدة.",
        ],
      },
      {
        title: "الأصالة والمراجعة البشرية",
        paragraphs: [
          "نكتب الأدلة والمقالات لتخدم قارئاً حقيقياً يحتاج إلى فهم وتطبيق، لا لمجرد زيادة عدد الصفحات. نراجع المادة لغوياً وتحريرياً، ونميز بين النص المنقول والشرح الذي يكتبه فريق المنصة. قد نستخدم أدوات تقنية للمساعدة في الفهرسة أو المسودة، لكن لا ننشر نصاً دينياً أو نسبة علمية دون مراجعة بشرية ومصدر قابل للتحقق. إذا لم تكتمل المادة أو تعذر إثبات معلومة، نؤجل نشرها بدلاً من ملء الصفحة بتكرار أو ادعاء.",
          "لا يوجد حد مضمون لعدد الكلمات أو الصفحات يضمن قبول الإعلانات. معيارنا هو الفائدة والوضوح والدقة وتجربة القراءة، مع تحديث المصادر عند تغيرها وإخفاء الصفحات الناقصة من الفهرسة العامة حتى تكتمل مراجعتها.",
        ],
      },
      {
        title: "كيف نكتب مادة نافعة؟",
        paragraphs: [
          "نبدأ من سؤال واضح يهم القارئ، ثم نرتب الإجابة من التعريف إلى السياق ثم الخطوة العملية. نستخدم عناوين وفقرات قصيرة وروابط داخلية تساعد على الانتقال بين القرآن والأذكار والقصص والمقالات، ونبتعد عن العناوين المبالغ فيها أو الوعود التي لا يمكن قياسها.",
          "عند وجود اختلاف في العرض أو المصطلح، نوضح طبيعة الاختلاف بدل إخفائه. وعند تعذر التحقق من معلومة، نذكر حدودها أو نحذفها. هذه المنهجية تحمي القارئ من الخلط بين التعليم العام والحكم الشرعي الملزم، وتحافظ على تجربة قراءة صادقة.",
        ],
      },
      {
        title: "طريقة التوثيق",
        steps: [
          "نحافظ على النص الأصلي في موضعه ولا نخلط بين الاقتباس والتفسير.",
          "نذكر اسم المصدر أو الكتاب أو الجهة عند توفره، ونضع رابطاً مباشراً للمصدر في المقالات التي تحتوي على مراجع.",
          "نوضح عندما تكون المعلومة تاريخية أو تعليمية عامة، ولا نقدمها على أنها حكم شرعي ملزم.",
          "نراجع الروابط والبيانات المنشورة دورياً، ونضع المادة قيد المراجعة عندما يكون النص ناقصاً أو المصدر غير كافٍ.",
        ],
      },
      {
        title: "التصحيح وحقوق النشر",
        paragraphs: [
          "إذا وجدت خطأ في نص أو نسبة أو رابط أو لاحظت مادة لا تحترم حقوق النشر، أرسل عنوان الصفحة وموضع المشكلة ومرجع التصحيح عبر {{contact}}. نتحقق من البلاغ ونصحح المادة أو نخفيها عند الحاجة، ولا نعتبر كثرة الصفحات أهم من دقة المعلومة.",
        ],
      },
      {
        title: "الخصوصية والإعلانات",
        paragraphs: [
          "أي إعلانات أو أدوات قياس مستقبلية تخضع لسياسة الخصوصية وإعدادات الموافقة المتاحة للزائر. راجع {{privacy}} و{{terms}} لمعرفة كيفية التعامل مع البيانات وخدمات الطرف الثالث.",
        ],
      },
    ],
  },
  en: {
    metaTitle: "Editorial and Sourcing Standards",
    metaDescription:
      "How ZIKR chooses Islamic content, shows its sources, corrects mistakes, and keeps general teaching apart from fatwa.",
    eyebrow: "Transparency first",
    heading: "Editorial and sourcing standards",
    intro:
      "This page explains how we choose what ZIKR publishes, how we keep a transmitted text apart from an explanation we wrote, and how a reader can report a mistake or an inaccurate source. Every source we use, and the rights position on it, is listed on the {{licences}} page.",
    contactLabel: "the contact page",
    privacyLabel: "the privacy policy",
    termsLabel: "the terms of use",
    licencesLabel: "sources and licences",
    updated: "Last updated: 5 September 2026 — ZIKR",
    blocks: [
      {
        title: "What we publish",
        paragraphs: [
          "The platform provides tools for reading, listening and organising the Quran, adhkar, supplications and hadith, alongside general teaching articles. We show a text as it stands in its source when it is transmitted, and we keep it apart from the explanation or practical guidance our editorial team writes.",
          "The teaching articles are not personal fatwas and not a substitute for asking people of knowledge. We do not attribute a statement to the Quran, the Sunnah or a named scholar without a source the reader can go back to, and we remove claims we cannot document rather than filling a page with unconfirmed information.",
        ],
      },
      {
        title: "Originality and human review",
        paragraphs: [
          "We write guides and articles to serve a real reader who needs to understand and to act, not merely to add pages. Material is reviewed for language and editing, and we distinguish a transmitted text from the explanation our team writes. We may use technical tools to help with indexing or a draft, but we do not publish religious text or a scholarly attribution without human review and a source that can be checked. If a piece is unfinished or a fact cannot be shown, we hold publication rather than filling the page with repetition or a claim.",
          "No word count or page count guarantees advertising approval. Our standard is usefulness, clarity, accuracy and the reading experience, with sources updated when they change and unfinished pages kept out of public indexing until their review is complete.",
        ],
      },
      {
        title: "How we write something useful",
        paragraphs: [
          "We start from a clear question the reader cares about, then order the answer from the definition to the context to the practical step. We use headings, short paragraphs and internal links that help a reader move between the Quran, adhkar, stories and articles, and we avoid inflated headlines and promises that cannot be measured.",
          "Where there is a difference in presentation or in a term, we explain what the difference is instead of hiding it. Where a fact cannot be verified, we say where its limits are or drop it. This is what keeps a reader from confusing general teaching with a binding religious ruling, and it keeps the reading honest.",
        ],
      },
      {
        title: "How we cite",
        steps: [
          "We keep the original text where it belongs and do not blend quotation with interpretation.",
          "We name the source, book or body where one exists, and link directly to it in articles that carry references.",
          "We say when a piece of information is historical or general teaching, and we never present it as a binding religious ruling.",
          "We review links and published data regularly, and mark a piece as under review when the text is incomplete or the source is not enough.",
        ],
      },
      {
        title: "Corrections and copyright",
        paragraphs: [
          "If you find a mistake in a text, an attribution or a link, or you notice material that does not respect copyright, send the page title, where the problem is, and the correction you are relying on through {{contact}}. We check the report and correct or hide the piece where that is needed; we do not treat a large number of pages as more important than an accurate one.",
        ],
      },
      {
        title: "Privacy and advertising",
        paragraphs: [
          "Any advertising or measurement tools we add are governed by the privacy policy and the consent settings available to the visitor. See {{privacy}} and {{terms}} for how data and third-party services are handled.",
        ],
      },
    ],
  },
} as const satisfies Record<Locale, unknown>;

type Block = (typeof copy)["ar"]["blocks"][number];
function withLinks(text: string, locale: Locale): ReactNode {
  const labels = copy[locale];
  const parts = text.split(/(\{\{contact\}\}|\{\{privacy\}\}|\{\{terms\}\}|\{\{licences\}\})/g);
  return parts.map((part, index) => {
    if (part === "{{contact}}") {
      return (
        <Link key={index} href="/contact" className="text-brand-gold underline">
          {labels.contactLabel}
        </Link>
      );
    }
    if (part === "{{privacy}}") {
      return (
        <Link key={index} href="/privacy" className="text-brand-gold underline">
          {labels.privacyLabel}
        </Link>
      );
    }
    if (part === "{{licences}}") {
      return (
        <Link key={index} href="/licences" className="text-brand-gold underline">
          {labels.licencesLabel}
        </Link>
      );
    }
    if (part === "{{terms}}") {
      return (
        <Link key={index} href="/terms" className="text-brand-gold underline">
          {labels.termsLabel}
        </Link>
      );
    }
    return part;
  });
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: "/editorial-policy",
  });
}

export default async function EditorialPolicyPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];

  return (
    <Container className="max-w-4xl space-y-8 py-12" dir={locale === "en" ? "ltr" : "rtl"}>
      <header className="space-y-4 text-center">
        <p className="text-sm font-semibold text-brand-gold/80">
          {text.eyebrow}
        </p>
        <h1 className="text-4xl font-bold text-brand-gold">
          {text.heading}
        </h1>
        <p className="mx-auto max-w-2xl text-lg leading-9 text-brand-cream/75">
          {text.intro}
        </p>
      </header>

      {text.blocks.map((block) => (
        <Card key={block.title} className="space-y-4 leading-9">
          <h2 className="text-2xl font-bold text-brand-gold">{block.title}</h2>
          {"steps" in block ? (
            <ol className="list-decimal space-y-3 pe-6 text-brand-cream/75">
              {(block.steps as readonly string[]).map((step) => (
                <li key={step.slice(0, 40)}>{step}</li>
              ))}
            </ol>
          ) : (
            (block.paragraphs as readonly string[]).map((paragraph) => (
              <p key={paragraph.slice(0, 40)} className="text-brand-cream/75">
                {withLinks(paragraph, locale)}
              </p>
            ))
          )}
        </Card>
      ))}

      <p className="text-center text-sm leading-7 text-brand-cream/55">
        {text.updated}
      </p>
    </Container>
  );
}
