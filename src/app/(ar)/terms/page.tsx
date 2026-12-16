import type { ReactNode } from 'react';
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { getRequestLocale } from '@/lib/i18n/server';
import type { Locale } from '@/lib/i18n';

/**
 * The terms are our own document, so both languages are declared here and the English
 * mirror renders the English one. `{{privacy}}` and `{{contact}}` are the two inline links.
 */
const copy = {
  ar: {
    heading: 'الشروط والأحكام',
    updated: 'آخر تحديث: 16 ديسمبر 2026',
    intro:
      'توضح هذه الصفحة طريقة استخدام منصة ZIKR وحدود الميزات والمحتوى والخدمات الخارجية.',
    privacyLabel: 'سياسة الخصوصية',
    contactLabel: 'تواصل معنا',
    footer: 'للاطلاع على تفاصيل معالجة البيانات والإعلانات، راجع {{privacy}}.',
    sections: [
      {
        title: '1. قبول الشروط',
        body: 'باستخدام منصة ZIKR أو أي من صفحاتها وتطبيقاتها، تقر بأنك قرأت هذه الشروط وفهمتها وتوافق على الالتزام بها. إذا لم توافق على أي جزء منها، فالرجاء عدم استخدام الميزات التي تتطلب قبولًا أو تسجيلًا.',
      },
      {
        title: '2. طبيعة الخدمة',
        body: 'تقدم ZIKR أدوات للقراءة والاستماع والمتابعة الشخصية، مثل المصحف، الأحاديث، الأذكار، الأدعية، مواقيت الصلاة، القبلة، الحفظ والمحتوى التعليمي. قد تختلف بعض النتائج بحسب إعدادات الجهاز والموقع ومصدر البيانات، ولذلك ينبغي مراجعة إعدادات المدينة وطريقة الحساب قبل الاعتماد على مواقيت الصلاة.',
      },
      {
        title: '3. الحساب والميزات الشخصية',
        body: 'تتطلب المفضلة والإشعارات والتقدم وبعض أدوات المتابعة تسجيل الدخول. أنت مسؤول عن الحفاظ على وسائل الوصول إلى حسابك وعن الإبلاغ عن أي استخدام غير مصرح به. لا نطلب منك إدخال كلمات مرور أو بيانات حساسة في البحث أو حقول المحتوى العامة.',
      },
      {
        title: '4. المحتوى الإسلامي والمصادر',
        body: 'نحرص على عرض القرآن والحديث والمحتوى الإسلامي من مصادر معروفة أو بيانات منشورة ومراجعة قدر الإمكان، ولا ينبغي اعتبار أي أداة آلية أو إجابة من الذكاء الاصطناعي فتوى أو بديلًا عن سؤال أهل العلم. لا تنسب المنصة قولًا أو حكمًا إلى عالم أو مصدر ما لم يتوفر له أصل منشور يمكن مراجعته.',
      },
      {
        title: '5. المحتوى الذي يقدمه المستخدم',
        body: 'عند إرسال محتوى أو قصيدة أو ملاحظة، تضمن أن لديك الحق في إرساله وأنه لا ينتهك حقوق الآخرين أو يشتمل على إساءة أو معلومات شخصية غير لازمة. تحتفظ بحقوقك في المحتوى الذي تملكه، وتمنح المنصة إذنًا محدودًا لتخزينه وعرضه وتشغيل الميزات التي طلبتها فقط.',
      },
      {
        title: '6. الإعلانات والخدمات الخارجية',
        body: 'قد تستخدم المنصة Google AdSense أو خدمات إعلانية أخرى بعد تفعيلها ومراجعة الموقع من قبل مزود الإعلان. قد تستخدم هذه الخدمات ملفات تعريف الارتباط أو تقنيات مشابهة وفق خيارات الموافقة والإعدادات المتاحة في بلدك. كما قد تتضمن بعض الصفحات روابط أو مشغلات من خدمات خارجية مثل YouTube وTikTok وSupabase ومزودي الصوت، وتخضع تلك الخدمات لسياساتها الخاصة.',
      },
      {
        title: '7. الخصوصية والأوفلاين والإشعارات',
        body: 'توضح {{privacy}} أنواع البيانات التي قد تعالجها المنصة. قد تُحفظ بعض البيانات على جهازك للعمل دون اتصال، وقد تتأخر مزامنة التقدم أو الإشعارات عند انقطاع الشبكة. يمكنك التحكم في إذن الإشعارات من إعدادات المتصفح أو الجهاز، ولا تطلب المنصة هذا الإذن تلقائيًا لمجرد فتح الصفحة.',
      },
      {
        title: '8. التوافر والحدود',
        body: 'نبذل جهدًا للحفاظ على استقرار الموقع، لكن لا نضمن استمرار كل خدمة خارجية أو توفر كل ميزة في كل جهاز أو منطقة. قد نوقف ميزة أو نحدّثها لأسباب أمنية أو تقنية، وسنحافظ قدر الإمكان على بيانات المستخدم ونعرض حالات الخطأ والتحميل بدل إظهار نتائج غير موثوقة.',
      },
      {
        title: '9. حقوق النشر والاستخدام المقبول',
        body: 'لا يجوز نسخ الموقع أو التحايل على حدود الاستخدام أو محاولة الوصول إلى البيانات الخاصة أو المسارات الإدارية أو تعطيل الخدمة. عند استخدام محتوى من مصدر خارجي، احترم شروط المصدر وحقوقه. إذا وجدت مادة تنتهك حقًا محفوظًا أو مصدرًا غير صحيح، أرسل التفاصيل عبر صفحة {{contact}} لمراجعتها.',
      },
      {
        title: '10. التعديلات والتواصل',
        body: 'قد نحدّث هذه الشروط عند إضافة ميزات أو تغيير طريقة معالجة البيانات. يظهر تاريخ التحديث في هذه الصفحة، ويُعد استمرار استخدام الميزات بعد التحديث قبولًا للنص المعدل. للاستفسارات المتعلقة بالمنصة أو الخصوصية أو المحتوى، استخدم قنوات التواصل المنشورة في صفحة تواصل معنا.',
      },
    ],
  },
  en: {
    heading: 'Terms of use',
    updated: 'Last updated: 16 December 2026',
    intro:
      'This page sets out how ZIKR is used, and the limits on its features, content and outside services.',
    privacyLabel: 'the privacy policy',
    contactLabel: 'contact us',
    footer: 'For how data and advertising are handled, see {{privacy}}.',
    sections: [
      {
        title: '1. Accepting these terms',
        body: 'By using ZIKR, or any of its pages and apps, you confirm that you have read these terms, understood them, and agree to keep to them. If you do not agree with any part of them, please do not use the features that need acceptance or an account.',
      },
      {
        title: '2. What the service is',
        body: 'ZIKR provides tools for reading, listening and personal tracking, such as the Quran, hadith, adhkar, supplications, prayer times, the qibla, memorisation and learning content. Some results vary with device settings, location and the source of the data, so check the city and the calculation method before you rely on prayer times.',
      },
      {
        title: '3. Accounts and personal features',
        body: 'Favorites, notifications, progress and some tracking tools need you to sign in. You are responsible for keeping access to your account and for reporting any use of it you did not authorise. We never ask you to enter passwords or sensitive data into search or public content fields.',
      },
      {
        title: '4. Islamic content and its sources',
        body: 'We work to present the Quran, hadith and Islamic content from known sources or published, reviewed data as far as we can, and no automated tool or AI answer should be treated as a fatwa or as a substitute for asking people of knowledge. The platform does not attribute a statement or a ruling to a scholar or a source unless a published original exists that can be checked.',
      },
      {
        title: '5. Content you send us',
        body: 'When you send content, a poem or a note, you confirm that you have the right to send it, that it does not infringe anyone else\'s rights, and that it contains no abuse and no personal information that is not needed. You keep your rights in the content you own, and you give the platform limited permission to store it, show it and run the features you asked for.',
      },
      {
        title: '6. Advertising and outside services',
        body: 'The platform may use Google AdSense or other advertising services once they are enabled and the site has been reviewed by the ad provider. Those services may use cookies or similar technologies according to the consent choices and settings available in your country. Some pages may also include links or players from outside services such as YouTube, TikTok, Supabase and audio providers, and those services are governed by their own policies.',
      },
      {
        title: '7. Privacy, offline use and notifications',
        body: '{{privacy}} explains the kinds of data the platform may process. Some data may be kept on your device so the site works offline, and progress or notifications may sync late when the network drops. You control the notification permission in your browser or device settings, and the platform does not ask for it automatically just because a page was opened.',
      },
      {
        title: '8. Availability and limits',
        body: 'We make an effort to keep the site stable, but we do not promise that every outside service stays up, or that every feature works on every device or in every region. We may pause or change a feature for security or technical reasons, and we will keep user data as far as we can and show error and loading states instead of unreliable results.',
      },
      {
        title: '9. Copyright and acceptable use',
        body: 'You may not copy the site, get around its usage limits, try to reach private data or admin routes, or disrupt the service. When you use content from an outside source, respect that source\'s terms and rights. If you find material that infringes a copyright or carries a wrong source, send the details through {{contact}} so we can review it.',
      },
      {
        title: '10. Changes and contact',
        body: 'We may update these terms when we add features or change how data is handled. The update date appears on this page, and continuing to use the features after an update counts as accepting the changed text. For questions about the platform, privacy or content, use the channels published on the contact page.',
      },
    ],
  },
} as const satisfies Record<Locale, unknown>;

/** Render a copy string that may carry the two inline links. */
function withLinks(text: string, locale: Locale): ReactNode {
  const parts = text.split(/(\{\{privacy\}\}|\{\{contact\}\})/g);
  const privacyLabel = copy[locale].privacyLabel;
  const contactLabel = copy[locale].contactLabel;
  return parts.map((part, index) => {
    if (part === '{{privacy}}') {
      return (
        <Link key={index} href="/privacy" className="text-brand-gold underline">
          {privacyLabel}
        </Link>
      );
    }
    if (part === '{{contact}}') {
      return (
        <Link key={index} href="/contact" className="text-brand-gold underline">
          {contactLabel}
        </Link>
      );
    }
    return part;
  });
}

export default async function TermsPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];

  return (
    <Container className="max-w-4xl space-y-8 py-12" dir={locale === 'en' ? 'ltr' : 'rtl'}>
      <header className="space-y-3 text-center">
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-brand-gold">{text.heading}</h1>
        <p className="arabic-muted">{text.updated}</p>
        <p className="mx-auto max-w-2xl leading-8 arabic-muted">
          {text.intro}
        </p>
      </header>

      <div className="space-y-5">
        {text.sections.map((section) => (
          <Card key={section.title} className="space-y-3 p-6 leading-8">
            <h2 className="text-2xl font-bold text-brand-gold">{section.title}</h2>
            <p className="arabic-muted">{withLinks(section.body, locale)}</p>
          </Card>
        ))}
      </div>

      <p className="text-center text-sm leading-7 arabic-muted">
        {withLinks(text.footer, locale)}
      </p>
    </Container>
  );
}
