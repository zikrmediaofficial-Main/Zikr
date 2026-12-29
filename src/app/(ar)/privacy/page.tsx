import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { getRequestLocale } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

const contactEmail = "zikrmediaofficial@gmail.com";

/**
 * The privacy policy is our own document, declared in both languages.
 *
 * The English text is a faithful rendering of the Arabic one: the same commitments, in the
 * same order, with nothing added and nothing dropped. An English reader on /en/privacy used
 * to get the Arabic policy, which is the one page where being handed a language you cannot
 * read is worst.
 */
const copy = {
  ar: {
    metaTitle: "سياسة الخصوصية",
    metaDescription:
      "سياسة خصوصية منصة ZIKR وبيان التعامل مع البيانات والحسابات والكوكيز والإعلانات وخدمات الطرف الثالث.",
    heading: "سياسة الخصوصية",
    updated: "آخر تحديث: 29 ديسمبر 2026",
    sections: [
      {
        title: "البيانات التي قد نعالجها",
        paragraphs: [
          "قد تستخدم المنصة بيانات الحساب الأساسية مثل البريد الإلكتروني ومعرّف المستخدم لتفعيل تسجيل الدخول والمفضلة وميزات المتابعة. لا ينبغي إدخال كلمات مرور أو بيانات مالية أو صحية أو أي معلومات حساسة في حقول البحث أو المحتوى العام.",
          "قد تُعالج بيانات تقنية محدودة مثل نوع المتصفح والصفحات التي تفتحها وأحداث الأداء والأخطاء لتشغيل الموقع وتحسينه. يستخدم نموذج التواصل البيانات التي ترسلها للرد على رسالتك ومراجعة البلاغ. لا نبيع هذه البيانات كمنتج إعلاني.",
        ],
      },
      {
        title: "ملفات تعريف الارتباط والجلسات",
        paragraphs: [
          "تستخدم المنصة ملفات ارتباط وتقنيات تخزين ضرورية لإدارة جلسات تسجيل الدخول وحماية الصفحات الخاصة وحفظ بعض تفضيلات الاستخدام. قد تعتمد بعض الوظائف على خدمات خارجية مثل Supabase وYouTube ومزودي الصوت أو الذكاء الاصطناعي عند تفعيلها.",
        ],
      },
      {
        title: "تكامل TikTok",
        paragraphs: [
          "عند ربط حساب TikTok من لوحة الإدارة، تتلقى المنصة معرّف الحساب المفتوح واسم العرض والصلاحيات التي منحها صاحب الحساب، وهي حاليًا user.info.basic، ويُضاف video.publish عند تفعيل النشر. يُخزَّن رمز التحديث على الخادم فقط، ولا يُعرض في الواجهة ولا يُشارك مع أي طرف.",
          "عند النشر تُرسل المنصة ملف الفيديو ووصفه إلى TikTok عبر Content Posting API. لا تتلقى المنصة رسائل TikTok الخاصة ولا قائمة المتابعين، ولا تبيع أي بيانات مستمدة من TikTok.",
        ],
      },
      {
        title: "أداء فيديوهات TikTok (Data Portability API)",
        paragraphs: [
          "بعد ربط حساب TikTok من صفحة حسابك، تقرأ المنصة عبر TikTok Data Portability API قائمة الفيديوهات المنشورة على ذلك الحساب، ومقاييس كل فيديو: المشاهدات والإعجابات والتعليقات والمشاركات ومتوسط مدة المشاهدة، وعدد متابعي الحساب ونموّهم. لا تقرأ المنصة فيديوهات حساب آخر، ولا رسائل TikTok، ولا بيانات حساب لا يملك المستخدم صلاحية عليه.",
          "تُستخدم هذه البيانات لغرض واحد: أن يرى صاحب الحساب أداء فيديوهاته المنشورة داخل المنصة، ويقارن ما ينشره من تلاوات وأذكار وقصص، فيقرر ما ينشره تاليًا. لا تُستخدم للإعلانات، ولا لاستهداف أحد بسبب معتقده، ولا تُشارك مع أي طرف آخر.",
          "تُخزَّن هذه البيانات مرتبطةً بحسابك وبسجل ربط TikTok الخاص بك، وتُحدَّث دوريًا ما دام الربط قائمًا، ولا تبقى بعد فصله. ورمز الوصول يُخزَّن على الخادم وحده، ولا يُعرض في الواجهة.",
          "فصل الحساب يحذف سجل الربط ورمز الوصول وما خُزّن من بيانات الأداء فورًا: افتح صفحة حسابك، ثم بطاقة «الحسابات المتصلة»، ثم «فصل الحساب» في صف TikTok وأكّد الحذف. وقبل الحذف تطلب المنصة من TikTok إلغاء تصريح التطبيق. ويمكنك كذلك طلب الحذف بالبريد الموضح أدناه.",
        ],
      },
      {
        title: "الإعلانات وخدمات Google والطرف الثالث",
        paragraphs: [
          "قد تعرض صفحات المقالات التحريرية على الموقع إعلانات Google AdSense بعد قبول الموقع وتفعيل حساب الناشر وإنشاء وحدة الإعلان. تظل هذه الميزة معطلة افتراضيًا في الشيفرة حتى يضبط مالك الحساب موافقة Google وإعدادات الناشر ومعرّف الوحدة. لا تُحمّل وحدات Google AdSense في قسم الأطفال أو أدوات العبادة أو تطبيق Android/iOS الأصلي.",
          "يطلب تكامل الموقع إعلانات غير مخصصة، تعتمد على سياق الصفحة الحالية بدلًا من سجل تصفح المستخدم، ولا نستخدم المعتقدات الدينية لاستهدافه. وقد تظل ملفات تعريف الارتباط أو معرّفات الأجهزة مستخدمة لتحديد تكرار الإعلان وإعداد تقارير مجمّعة؛ لذلك يلزم الحصول على الموافقة حيث يفرضها القانون. يحمّل الموقع Google Funding Choices بعد حالة موافقة افتراضية بالرفض، لكن ظهور رسالة الموافقة وتوافق إعداداتها الفعلية يعتمدان على إعدادات الناشر في Google Privacy & Messaging، ولا تثبت الشيفرة وحدها أن حساب Google أو الموقع قد اجتاز المراجعة.",
          "قد تستخدم خدمات إعلانية خارجية أخرى روابط أو تقنيات خاصة بها وفق إعداداتها وسياساتها، وتظل خاضعة لمراجعة وموافقة منفصلة. يستطيع المستخدم مراجعة معلومات Google المتعلقة باستخدام البيانات وإدارة تفضيلات الإعلانات من الأدوات التي توفرها Google. لطلبات الخصوصية أو ممارسة الحقوق المتاحة في نطاق القوانين المعمول بها، تواصل معنا عبر البريد الموضح أدناه.",
        ],
      },
      {
        title: "خصوصية الأطفال",
        paragraphs: [
          "قسم الأطفال مخصص للمحتوى التعليمي ولا نطلب من الأطفال إنشاء حساب أو إدخال بيانات شخصية للوصول إلى المحتوى العام. لا تُحمّل وحدات Google AdSense فيه. ينبغي للوالدين أو الأوصياء متابعة استخدام الطفل للإنترنت والأدوات الرقمية، خصوصاً عند الانتقال إلى خدمات خارجية مثل YouTube التي تخضع لسياساتها الخاصة.",
        ],
      },
      {
        title: "حقوق المستخدم وطلبات البيانات",
        paragraphs: [
          "يمكنك تسجيل الخروج في أي وقت. لطلب الوصول إلى بيانات حسابك أو تصحيحها أو حذفها، أرسل البريد المستخدم في الحساب ووصف الطلب إلى {{email}}. قد نطلب التحقق من ملكية الحساب قبل تنفيذ الطلب، ونحتفظ بالسجلات التي يلزم الاحتفاظ بها لأسباب أمنية أو قانونية فقط.",
        ],
      },
      {
        title: "تحديثات السياسة",
        paragraphs: [
          "قد تتغير هذه السياسة عند إضافة ميزات أو خدمات خارجية أو متطلبات قانونية جديدة. يظهر تاريخ آخر تحديث في أعلى الصفحة، وسنحاول توضيح التغييرات المهمة بلغة واضحة. هذه السياسة تصف ممارسات المنصة بصورة عامة ولا تُغني عن مراجعة شروط مزودي الخدمات الخارجية.",
        ],
      },
    ],
  },
  en: {
    metaTitle: "Privacy Policy",
    metaDescription:
      "ZIKR's privacy policy: how data, accounts, cookies, advertising and third-party services are handled.",
    heading: "Privacy Policy",
    updated: "Last updated: 29 December 2026",
    sections: [
      {
        title: "Data we may process",
        paragraphs: [
          "The platform may use basic account data, such as your email address and user ID, to run sign-in, favorites and tracking features. You should not enter passwords, financial or health data, or any sensitive information into search or public content fields.",
          "Limited technical data may be processed, such as your browser type, the pages you open, and performance and error events, in order to run and improve the site. The contact form uses the data you send to answer your message and review the report. We do not sell this data as an advertising product.",
        ],
      },
      {
        title: "Cookies and sessions",
        paragraphs: [
          "The platform uses cookies and storage technologies that are necessary to manage sign-in sessions, protect private pages and keep some usage preferences. Some functions may depend on outside services such as Supabase, YouTube, and audio or AI providers, when those are enabled.",
        ],
      },
      {
        title: "TikTok integration",
        paragraphs: [
          "When a TikTok account is connected from the admin panel, the platform receives the account's open ID, its display name and the scopes the account holder granted - currently user.info.basic, plus video.publish when publishing is enabled. The refresh token is stored on the server only; it is never shown in the interface and never shared with anyone.",
          "When publishing, the platform sends the video file and its description to TikTok through the Content Posting API. The platform does not receive TikTok direct messages or follower lists, and does not sell any data obtained from TikTok.",
        ],
      },
      {
        title: "TikTok video performance (Data Portability API)",
        paragraphs: [
          "When a TikTok account is connected from your profile page, the platform reads through the TikTok Data Portability API the list of videos published on that account and each video's metrics: views, likes, comments, shares and average watch time, together with the account's follower count and growth. It does not read another account's videos, TikTok messages, or any account the user has no authority over.",
          "This data is used for one purpose: to let the account holder see how the videos they publish are performing inside the platform, and compare recitations, remembrances and stories, so they can decide what to publish next. It is not used for advertising, not used to target anyone for their belief, and not shared with anyone else.",
          "It is stored against your account and your TikTok connection record, refreshed periodically while the connection is active, and it does not outlive that connection. The access token is held on the server only and is never shown in the interface.",
          "Disconnecting deletes the connection record, the access token and any stored performance data immediately: open your profile page, the \"Connected accounts\" card, press \"Disconnect\" on the TikTok row and confirm. Before deleting, the platform asks TikTok to revoke the app's authorisation. You can also request deletion by email at the address below.",
        ],
      },
      {
        title: "Advertising, Google and third-party services",
        paragraphs: [
          "Editorial article pages on the site may show Google AdSense ads once the site is accepted, the publisher account is active and an ad unit exists. The feature stays off by default in the code until the account owner sets Google approval, the publisher settings and the unit ID. Google AdSense units are not loaded in the kids section, in worship tools, or in the native Android/iOS app.",
          "The site's integration requests non-personalised ads, based on the context of the current page rather than your browsing history, and we do not use religious belief to target you. Cookies or device identifiers may still be used to cap how often an ad is shown and to produce aggregated reports, which is why consent is required where the law demands it. The site loads Google Funding Choices after a default consent state of denied, but whether the consent message appears, and whether its actual settings match, depend on the publisher's settings in Google Privacy & Messaging; the code alone does not prove that the Google account or the site has passed review.",
          "Other outside advertising services may use their own links or technologies under their own settings and policies, and they remain subject to separate review and approval. You can review Google's information about data use and manage ad preferences through the tools Google provides. For privacy requests, or to exercise rights available under the laws that apply to you, contact us at the address below.",
        ],
      },
      {
        title: "Children's privacy",
        paragraphs: [
          "The kids section is for learning content, and we do not ask children to create an account or enter personal data to reach public content. Google AdSense units are not loaded there. Parents or guardians should follow a child's use of the internet and digital tools, especially when following links to outside services such as YouTube, which are governed by their own policies.",
        ],
      },
      {
        title: "Your rights and data requests",
        paragraphs: [
          "You can sign out at any time. To ask for access to your account data, or to have it corrected or deleted, send the email used on the account and a description of the request to {{email}}. We may ask you to confirm the account is yours before we act on the request, and we keep only the records we must keep for security or legal reasons.",
        ],
      },
      {
        title: "Changes to this policy",
        paragraphs: [
          "This policy may change when features, outside services or new legal requirements arrive. The last update date appears at the top of the page, and we will try to explain important changes in plain language. This policy describes the platform's practices in general terms and does not replace reading the terms of the outside providers we use.",
        ],
      },
    ],
  },
} as const satisfies Record<Locale, unknown>;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: "/privacy",
  });
}

export default async function PrivacyPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];

  return (
    <Container className="max-w-4xl space-y-8 py-12" dir={locale === "en" ? "ltr" : "rtl"}>
      <section className="space-y-4 text-center">
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-brand-gold">{text.heading}</h1>
        <p className="arabic-muted">{text.updated}</p>
      </section>

      {text.sections.map((section) => (
        <Card key={section.title} className="space-y-4 leading-8">
          <h2 className="text-2xl font-semibold text-brand-gold">{section.title}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph.slice(0, 40)} className="arabic-muted">
              {paragraph.includes("{{email}}")
                ? paragraph.split("{{email}}").map((part, index, all) => (
                    <span key={index}>
                      {part}
                      {index < all.length - 1 ? (
                        <a href={`mailto:${contactEmail}`} className="mx-1 text-brand-gold underline">
                          {contactEmail}
                        </a>
                      ) : null}
                    </span>
                  ))
                : paragraph}
            </p>
          ))}
        </Card>
      ))}
    </Container>
  );
}
