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
    metaDescription:
      "كيفية حذف البيانات المرتبطة باستخدام TikTok أو Facebook مع منصة ZIKR: بيانات TikTok تُحذف من صفحة حسابك، وبيانات Facebook بالطلب الموضح هنا.",
    updated: "آخر تحديث: 29 ديسمبر 2026",
    intro:
      "تحتفظ منصة ZIKR ببيانات محدودة عن حسابك وعن الحسابات التي تربطها بها. بيانات TikTok تُحذف مباشرة من صفحة حسابك، وبيانات Facebook بالطلب الموضح في هذه الصفحة. وفي الحالتين يمكنك مراسلتنا بالبريد أدناه.",
    tiktokTitle: "حذف بيانات TikTok",
    tiktokSteps: [
      "سجّل الدخول إلى ZIKR، ثم افتح صفحة حسابك.",
      "ابحث عن بطاقة «الحسابات المتصلة»، ثم صف TikTok.",
      "اضغط «فصل الحساب»، ثم راجع ما سيُحذف واضغط «تأكيد الفصل».",
    ],
    tiktokWhatTitle: "ما الذي يُحذف ومتى",
    tiktokWhat:
      "يُحذف فور التأكيد صف الربط الذي يحمل رمز الوصول ومعرّف حساب TikTok واسمه والصلاحيات الممنوحة وتاريخ الربط، وأي بيانات أداء مخزّنة عن الحساب. وقبل الحذف تطلب ZIKR من TikTok إلغاء تصريح التطبيق، فيختفي التطبيق من قائمة التطبيقات المصرّح لها عندك. لا يبقى لدى ZIKR ما يعيدها إلى حسابك.",
    tiktokAfter:
      "فصل الحساب من ZIKR لا يحذف بياناتك من TikTok نفسه. لإدارة ما تحتفظ به TikTok، استخدم إعدادات الخصوصية والأمان هناك، أو أزل وصول التطبيق من قائمة التطبيقات المصرّح لها.",
    tiktokLinkLabel: "افتح صفحة حسابك",
    emailTitle: "طلب حذف بيانات Facebook بالبريد",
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
    mailSubject: "طلب حذف بيانات من ZIKR",
    mailBody:
      "أرغب في طلب حذف البيانات التي تحتفظ بها منصة ZIKR عن استخدامي TikTok أو Facebook.\n\n" +
      "المنصة المعنية (TikTok أو Facebook):\n" +
      "البريد الإلكتروني المرتبط بحساب ZIKR (إن وجد):\n" +
      "رابط صفحة Facebook أو معرّفها (إن كان الطلب متعلقًا بها):\n" +
      "تفاصيل إضافية تساعد في التحقق من الطلب:\n",
  },
  en: {
    metaTitle: "Data Deletion",
    metaDescription:
      "How to delete the data linked to your use of TikTok or Facebook with ZIKR: TikTok data is deleted from your profile page, Facebook data through the request on this page.",
    updated: "Last updated: 29 December 2026",
    intro:
      "ZIKR keeps limited data about your account and about the accounts you connect to it. TikTok data is deleted straight from your profile page, and Facebook data through the request on this page. Either way you can also write to us at the address below.",
    tiktokTitle: "Deleting TikTok data",
    tiktokSteps: [
      "Sign in to ZIKR, then open your profile page.",
      "Find the \"Connected accounts\" card, then the TikTok row.",
      "Press \"Disconnect\", review what will be deleted, then press \"Confirm disconnect\".",
    ],
    tiktokWhatTitle: "What is deleted, and when",
    tiktokWhat:
      "Confirming deletes the connection row straight away: the access token, the TikTok account id and name, the permissions granted and the connection date, plus any performance data stored for the account. Before deleting, ZIKR asks TikTok to revoke the app's authorisation, so the app disappears from your list of authorised apps. Nothing is left that could take ZIKR back to your account.",
    tiktokAfter:
      "Disconnecting from ZIKR does not delete your data from TikTok itself. To manage what TikTok holds, use its privacy and security settings, or remove the app from its list of authorised apps.",
    tiktokLinkLabel: "Open your profile page",
    emailTitle: "Requesting deletion of Facebook data by email",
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
    mailSubject: "Data deletion request for ZIKR",
    mailBody:
      "I would like to request deletion of the data ZIKR holds about my use of TikTok or Facebook.\n\n" +
      "Platform concerned (TikTok or Facebook):\n" +
      "Email linked to my ZIKR account (if any):\n" +
      "Facebook page link or ID (if the request concerns it):\n" +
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
        <h2 className="text-2xl font-semibold text-brand-gold">{text.tiktokTitle}</h2>
        <ol className="list-decimal space-y-2 pe-6 arabic-muted">
          {text.tiktokSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="arabic-muted">
          <strong className="font-semibold">{text.tiktokWhatTitle}: </strong>
          {text.tiktokWhat}
        </p>
        <p className="arabic-muted">{text.tiktokAfter}</p>
        <Link
          href="/profile"
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-brand-gold/40 px-5 py-3 font-semibold text-brand-gold transition hover:bg-brand-gold/10"
        >
          {text.tiktokLinkLabel}
        </Link>
      </Card>

      <Card className="space-y-4 p-6 leading-8">
        <h2 className="text-2xl font-semibold text-brand-gold">{text.emailTitle}</h2>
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
