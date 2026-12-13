/**
 * Every runtime variable the app reads, in one registry.
 *
 * The admin secrets screen is generated from this list, so a variable that the
 * code reads and is missing here is a variable the owner cannot manage. Keys are
 * grouped by the service they belong to; `publicAtBuild` marks the NEXT_PUBLIC_*
 * values that Next.js inlines at build time.
 */
export type SecretGroup =
  | "supabase"
  | "cloudflare"
  | "site"
  | "media"
  | "ai"
  | "social"
  | "publishing"
  | "analytics"
  | "video";

export type SecretDefinition = {
  key: string;
  label: string;
  group: SecretGroup;
  description: string;
  required: boolean;
  testable: boolean;
  publicAtBuild?: boolean;
};

export const SECRET_GROUPS: { id: SecretGroup; label: string }[] = [
  { id: "supabase", label: "قاعدة البيانات" },
  { id: "cloudflare", label: "الاستضافة و DNS" },
  { id: "site", label: "الموقع والأمان" },
  { id: "media", label: "الصور والفيديو" },
  { id: "ai", label: "الذكاء الاصطناعي" },
  { id: "social", label: "النشر على السوشيال" },
  { id: "publishing", label: "النشر والتشغيل" },
  { id: "analytics", label: "التحليلات" },
  { id: "video", label: "توليد الفيديو" },
];

export const SECRET_REGISTRY: SecretDefinition[] = [
  {
    key: "SUPABASE_URL",
    label: "عنوان قاعدة البيانات",
    group: "supabase",
    description: "عنوان مشروع سوبابيس الذي يقرأ منه الموقع ويكتب.",
    required: true,
    testable: true,
  },
  {
    key: "NEXT_PUBLIC_SUPABASE_URL",
    label: "عنوان قاعدة البيانات للمتصفح",
    group: "supabase",
    description: "نفس العنوان، ويُدمج في حزمة المتصفح وقت البناء.",
    required: true,
    testable: true,
    publicAtBuild: true,
  },
  {
    key: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    label: "المفتاح العام (anon)",
    group: "supabase",
    description: "المفتاح العام الذي يستخدمه المتصفح، محكوم بسياسات RLS.",
    required: true,
    testable: true,
    publicAtBuild: true,
  },
  {
    key: "SUPABASE_SERVICE_ROLE_KEY",
    label: "مفتاح الخدمة (service role)",
    group: "supabase",
    description: "مفتاح الخادم الكامل. لا يظهر في المتصفح أبدًا.",
    required: true,
    testable: true,
  },
  {
    key: "CLOUDFLARE_API_TOKEN",
    label: "توكن كلاودفلير",
    group: "cloudflare",
    description: "توكن API لإدارة الاستضافة والنطاق.",
    required: false,
    testable: true,
  },
  {
    key: "CLOUDFLARE_ACCOUNT_ID",
    label: "معرّف حساب كلاودفلير",
    group: "cloudflare",
    description: "رقم الحساب الذي يضم المشروع.",
    required: false,
    testable: true,
  },
  {
    key: "CLOUDFLARE_ZONE_ID",
    label: "معرّف النطاق في كلاودفلير",
    group: "cloudflare",
    description: "معرّف الـ zone الخاص بنطاق الموقع.",
    required: false,
    testable: true,
  },
  {
    key: "CLOUDFLARE_PAGES_PROJECT",
    label: "اسم مشروع الصفحات",
    group: "cloudflare",
    description: "اسم مشروع Cloudflare Pages الذي يُنشر عليه الموقع.",
    required: false,
    testable: true,
  },
  {
    key: "NEXT_PUBLIC_SITE_URL",
    label: "عنوان الموقع",
    group: "site",
    description: "العنوان الرسمي الذي تُبنى عليه الروابط والخرائط.",
    required: true,
    testable: true,
    publicAtBuild: true,
  },
  {
    key: "INTERNAL_JOB_SECRET",
    label: "سر المهام الداخلية",
    group: "site",
    description: "يحمي مسارات المهام المجدولة من الاستدعاء الخارجي.",
    required: false,
    testable: true,
  },
  {
    key: "WEBHOOK_SECRET",
    label: "سر الويبهوك",
    group: "site",
    description: "يتحقق من أن نداءات الويبهوك قادمة من مصدرها.",
    required: false,
    testable: true,
  },
  {
    key: "OAUTH_STATE_SECRET",
    label: "سر حالة OAuth",
    group: "site",
    description: "يوقّع حالة تسجيل الدخول الخارجي.",
    required: false,
    testable: true,
  },
  {
    key: "CLOUDINARY_CLOUD_NAME",
    label: "اسم حساب كلاوديناري",
    group: "media",
    description: "الحساب الذي تُرفع عليه الصور والفيديوهات.",
    required: false,
    testable: true,
  },
  {
    key: "CLOUDINARY_API_KEY",
    label: "مفتاح كلاوديناري",
    group: "media",
    description: "مفتاح الرفع على كلاوديناري.",
    required: false,
    testable: true,
  },
  {
    key: "CLOUDINARY_API_SECRET",
    label: "سر كلاوديناري",
    group: "media",
    description: "سر توقيع عمليات الرفع والحذف.",
    required: false,
    testable: true,
  },
  {
    key: "GEMINI_API_KEY",
    label: "مفتاح Gemini",
    group: "ai",
    description: "المفتاح الذي يجيب منه المساعد الروحي.",
    required: false,
    testable: true,
  },
  {
    key: "GEMINI_MODEL",
    label: "موديل Gemini",
    group: "ai",
    description: "اسم الموديل المستخدم في الإجابات.",
    required: false,
    testable: false,
  },
  {
    key: "AI_GATEWAY_API_KEY",
    label: "مفتاح بوابة الذكاء الاصطناعي",
    group: "ai",
    description: "مفتاح بوابة بديلة عند تعطّل المفتاح الأساسي.",
    required: false,
    testable: false,
  },
  {
    key: "HF_TOKEN",
    label: "توكن Hugging Face",
    group: "ai",
    description: "يستخدمه مولّد الفيديو.",
    required: false,
    testable: true,
  },
  {
    key: "YOUTUBE_CLIENT_ID",
    label: "معرّف عميل يوتيوب",
    group: "social",
    description: "من مشروع جوجل المستخدم للرفع.",
    required: false,
    testable: false,
  },
  {
    key: "GOOGLE_CLIENT_ID",
    label: "معرّف عميل Google",
    group: "analytics",
    description: "معرّف عميل OAuth المستخدم لربط Google Analytics 4.",
    required: false,
    testable: false,
  },
  {
    key: "GOOGLE_CLIENT_SECRET",
    label: "سر عميل Google",
    group: "analytics",
    description: "سر عميل OAuth المستخدم لربط Google Analytics 4.",
    required: false,
    testable: false,
  },
  {
    key: "GA4_PROPERTY_ID",
    label: "معرّف خاصية GA4",
    group: "analytics",
    description: "معرّف الخاصية التي تُقرأ منها أرقام التحليلات.",
    required: false,
    testable: false,
  },
  {
    key: "GA4_REFRESH_TOKEN",
    label: "رمز تحديث GA4",
    group: "analytics",
    description: "رمز التحديث الذي يقرأ به الخادم أرقام GA4.",
    required: false,
    testable: false,
  },
  {
    key: "YOUTUBE_CLIENT_SECRET",
    label: "سر عميل يوتيوب",
    group: "social",
    description: "سر عميل يوتيوب.",
    required: false,
    testable: false,
  },
  {
    key: "YOUTUBE_REFRESH_TOKEN",
    label: "توكن تحديث يوتيوب",
    group: "social",
    description: "يسمح بالرفع بدون إعادة تسجيل دخول.",
    required: false,
    testable: false,
  },
  {
    key: "YOUTUBE_CHANNEL_ID",
    label: "معرّف قناة يوتيوب",
    group: "social",
    description: "القناة التي تُنشر عليها الفيديوهات.",
    required: false,
    testable: true,
  },
  {
    key: "YOUTUBE_API_KEY",
    label: "مفتاح يوتيوب للقراءة",
    group: "social",
    description: "لقراءة البيانات العامة للفيديوهات.",
    required: false,
    testable: true,
  },
  {
    key: "FACEBOOK_APP_ID",
    label: "معرّف تطبيق فيسبوك",
    group: "social",
    description: "تطبيق ميتا المستخدم للنشر.",
    required: false,
    testable: false,
  },
  {
    key: "FACEBOOK_APP_SECRET",
    label: "سر تطبيق فيسبوك",
    group: "social",
    description: "سر تطبيق ميتا.",
    required: false,
    testable: false,
  },
  {
    key: "FACEBOOK_PAGE_ACCESS_TOKEN",
    label: "توكن صفحة فيسبوك",
    group: "social",
    description: "توكن النشر على الصفحة.",
    required: false,
    testable: true,
  },
  {
    key: "FACEBOOK_PAGE_ID",
    label: "معرّف صفحة فيسبوك",
    group: "social",
    description: "الصفحة التي تُنشر عليها المنشورات.",
    required: false,
    testable: true,
  },
  {
    key: "GITHUB_TOKEN",
    label: "توكن جيتهاب",
    group: "publishing",
    description: "يستخدمه نشر المحتوى وتشغيل المهام.",
    required: false,
    testable: true,
  },
  {
    key: "GITHUB_DISPATCH_TOKEN",
    label: "توكن تشغيل المهام على جيتهاب",
    group: "publishing",
    description: "لتشغيل سير العمل من الموقع.",
    required: false,
    testable: true,
  },
  {
    key: "NEXT_PUBLIC_GA_MEASUREMENT_ID",
    label: "معرّف Google Analytics",
    group: "analytics",
    description: "يُدمج في المتصفح لقياس الزيارات.",
    required: false,
    testable: false,
    publicAtBuild: true,
  },
  {
    key: "NEXT_PUBLIC_GTM_ID",
    label: "معرّف Google Tag Manager",
    group: "analytics",
    description: "حاوية الوسوم في المتصفح.",
    required: false,
    testable: false,
    publicAtBuild: true,
  },
  {
    key: "NEXT_PUBLIC_ADSENSE_CLIENT",
    label: "معرّف AdSense",
    group: "analytics",
    description: "معرّف ناشر الإعلانات.",
    required: false,
    testable: false,
    publicAtBuild: true,
  },
  {
    key: "FREE_VIDEO_PROVIDER_URL",
    label: "عنوان مزوّد الفيديو",
    group: "video",
    description: "خدمة توليد الفيديو البديلة.",
    required: false,
    testable: true,
  },
  {
    key: "FREE_VIDEO_PROVIDER_TOKEN",
    label: "توكن مزوّد الفيديو",
    group: "video",
    description: "توكن تلك الخدمة.",
    required: false,
    testable: false,
  },
  {
    key: "COMFYUI_BASE_URL",
    label: "عنوان ComfyUI",
    group: "video",
    description: "خادم التوليد المحلي.",
    required: false,
    testable: true,
  },
  {
    key: "AUTH_CALLBACK_URL",
    label: "مسار عودة تسجيل الدخول",
    group: "site",
    description: "يُحسب من عنوان الموقع ويُستخدم في OAuth.",
    required: false,
    testable: false,
  },
  {
    key: "HADITH_API_BASE_URL",
    label: "عنوان واجهة الحديث",
    group: "site",
    description: "المصدر الخارجي لأحاديث المكتبة.",
    required: false,
    testable: true,
  },
  {
    key: "NOMINATIM_BASE_URL",
    label: "عنوان خدمة المواقع",
    group: "site",
    description: "تُستخدم لتحويل الإحداثيات إلى عنوان.",
    required: false,
    testable: true,
  },
  {
    key: "SOCIAL_PUBLISH_FACEBOOK_ENABLED",
    label: "تشغيل النشر على فيسبوك",
    group: "social",
    description: "مفتاح تشغيل أو إيقاف.",
    required: false,
    testable: false,
  },
  {
    key: "SOCIAL_PUBLISH_YOUTUBE_ENABLED",
    label: "تشغيل النشر على يوتيوب",
    group: "social",
    description: "مفتاح تشغيل أو إيقاف.",
    required: false,
    testable: false,
  },
  {
    key: "FACEBOOK_GRAPH_API_VERSION",
    label: "إصدار Graph API",
    group: "social",
    description: "إصدار واجهة ميتا المستخدم.",
    required: false,
    testable: false,
  },
];

export function getSecretDefinition(key: string): SecretDefinition | undefined {
  return SECRET_REGISTRY.find((entry) => entry.key === key);
}

export function secretsByGroup(): { id: SecretGroup; label: string; entries: SecretDefinition[] }[] {
  return SECRET_GROUPS.map((group) => ({
    ...group,
    entries: SECRET_REGISTRY.filter((entry) => entry.group === group.id),
  })).filter((group) => group.entries.length > 0);
}
