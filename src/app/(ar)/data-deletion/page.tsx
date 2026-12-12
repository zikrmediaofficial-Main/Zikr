import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { pageMetadata } from "@/lib/site";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { getRequestLocale } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

const contactEmail = "zikrmediaofficial@gmail.com";

/**
 * Page copy lives in both languages.
 *
 * This page is one we wrote ourselves, so an English reader getting Arabic prose on /en is a
 * defect rather than content: the English tree mirrors this page, and the mirror inherits
 * whatever language the copy is declared in.
 */
const copy = {
  ar: {
    metaTitle: "حذف بيانات المستخدم",
    metaDescription: "كيفية طلب حذف البيانات المرتبطة باستخدام Facebook مع منصة ZIKR.",
    updated: "آخر تحديث: 21 أكتوبر 2026",
    intro:
      "يمكنك طلب حذف البيانات المرتبطة باستخدام Facebook مع منصة ZIKR من خلال الخطوات الموضحة في هذه الصفحة.",
    howTitle: "كيفية تقديم طلب الحذف",
    steps: [
      "اضغط على زر «إرسال طلب حذف البيانات» لفتح رسالة بريد إلكتروني جاهزة.",
      "اذكر البريد الإلكتروني المرتبط بحسابك إن وجد، ورابط صفحة Facebook أو معرّفها إن كان الطلب متعلقًا بربط الصفحة.",
      "أرسل الطلب من بريد يمكنك الوصول إليه حتى نتمكن من التواصل معك والتحقق من ملكيته عند الحاجة.",
    ],
    warning:
      "لا ترسل كلمة مرور Facebook أو Access Token أو App Secret. لا نطلب هذه المعلومات لإتمام طلب الحذف.",
    button: "إرسال طلب حذف البيانات",
    afterTitle: "ما الذي يحدث بعد الطلب؟",
    afterBody:
      "سنراجع الطلب ونتحقق من ملكيته عند الحاجة، ثم نحذف البيانات المرتبطة التي يمكن حذفها وفق أنظمة ZIKR والتزاماتها القانونية والأمنية. قد نحتفظ بحد أدنى من السجلات عندما يكون الاحتفاظ بها مطلوبًا قانونيًا أو ضروريًا لأمن الخدمة. سنتواصل معك عبر البريد إذا احتجنا معلومات إضافية أو لتأكيد إتمام الطلب.",
    afterNote:
      "طلب حذف بيانات ZIKR لا يحذف بياناتك من Facebook نفسه. لإدارة البيانات الموجودة لدى Meta، استخدم إعدادات حسابك أو أدوات الخصوصية التي توفرها Meta.",
    footerMore: "لمزيد من التفاصيل، راجع",
    privacyLink: "سياسة الخصوصية",
    footerContact: "للتواصل المباشر:",
    mailSubject: "طلب حذف بيانات Facebook من ZIKR",
    mailBody:
      "أرغب في طلب حذف البيانات المرتبطة باستخدام Facebook مع منصة ZIKR.\n\n" +
      "البريد الإلكتروني المرتبط بحساب ZIKR (إن وجد):\n" +
      "رابط صفحة Facebook أو معرّفها (إن وجد):\n" +
      "تفاصيل إضافية تساعد في التحقق من الطلب:\n",
  },
  en: {
    metaTitle: "Data Deletion",
    metaDescription: "How to ask ZIKR to delete the data linked to your use of Facebook.",
    updated: "Last updated: 21 October 2026",
    intro:
      "You can ask ZIKR to delete the data linked to your use of Facebook by following the steps on this page.",
    howTitle: "How to send a deletion request",
    steps: [
      "Press the \"Send a data deletion request\" button to open a ready-made email.",
      "Include the email address linked to your account if there is one, and the Facebook page link or ID if the request concerns a linked page.",
      "Send it from an address you can reach, so we can reply and confirm the request is yours when we need to.",
    ],
    warning:
      "Do not send your Facebook password, an access token or an app secret. We never ask for them to complete a deletion request.",
    button: "Send a data deletion request",
    afterTitle: "What happens after the request",
    afterBody:
      "We review the request and confirm it is yours when that is needed, then delete the linked data we are able to delete under ZIKR's rules and its legal and security obligations. We may keep a minimal record where keeping it is legally required or necessary for the security of the service. We will write to you if we need more information, or to confirm the request is done.",
    afterNote:
      "A ZIKR data deletion request does not delete your data from Facebook itself. To manage what Meta holds, use your account settings or the privacy tools Meta provides.",
    footerMore: "For more detail, see",
    privacyLink: "the privacy policy",
    footerContact: "To contact us directly:",
    mailSubject: "Facebook data deletion request for ZIKR",
    mailBody:
      "I would like to request deletion of the data linked to my use of Facebook with ZIKR.\n\n" +
      "Email linked to my ZIKR account (if any):\n" +
      "Facebook page link or ID (if any):\n" +
      "Anything else that helps you verify this request:\n",
  },
} as const satisfies Record<Locale, unknown>;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: "/data-deletion",
  });
}

export default async function DataDeletionPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];
  const subject = encodeURIComponent(text.mailSubject);
  const body = encodeURIComponent(text.mailBody);
  const mailto = `mailto:${contactEmail}?subject=${subject}&body=${body}`;

  return (
    <Container className="max-w-4xl py-12" dir={locale === "en" ? "ltr" : "rtl"}>
      <article aria-labelledby="data-deletion-title" className="space-y-8">
      <header className="space-y-3 text-center">
        <h1 id="data-deletion-title" className="text-4xl font-bold text-brand-gold">{text.metaTitle}</h1>
        <p className="arabic-muted">{text.updated}</p>
        <p className="mx-auto max-w-2xl leading-8 arabic-muted">
          {text.intro}
        </p>
      </header>

      <Card className="space-y-4 p-6 leading-8">
        <h2 className="text-2xl font-semibold text-brand-gold">{text.howTitle}</h2>
        <ol className="list-decimal space-y-2 pe-6 arabic-muted">
          {text.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="arabic-muted">
          {text.warning}
        </p>
        <a
          href={mailto}
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-gold px-5 py-3 font-semibold text-black transition hover:opacity-90"
        >
          {text.button}
        </a>
      </Card>

      <Card className="space-y-4 p-6 leading-8">
        <h2 className="text-2xl font-semibold text-brand-gold">{text.afterTitle}</h2>
        <p className="arabic-muted">
          {text.afterBody}
        </p>
        <p className="arabic-muted">
          {text.afterNote}
        </p>
      </Card>

      <p className="text-center leading-8 arabic-muted">
        {text.footerMore}{" "}
        <Link href="/privacy" className="text-brand-gold underline">
          {text.privacyLink}
        </Link>
        . {text.footerContact}{" "}
        <a href={`mailto:${contactEmail}`} className="text-brand-gold underline">
          {contactEmail}
        </a>
        .
      </p>
      </article>
    </Container>
  );
}
