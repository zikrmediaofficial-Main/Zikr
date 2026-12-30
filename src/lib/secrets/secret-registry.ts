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
  | "video"
  | "ops"
  | "android";

export type SecretDefinition = {
  key: string;
  label: string;
  group: SecretGroup;
  description: string;
  required: boolean;
  testable: boolean;
  publicAtBuild?: boolean;
  /**
   * Read before the vault can be opened, so it must also exist in the host
   * environment (or in the Supabase account). Storing it here is a backup copy,
   * never the only one.
   */
  bootstrap?: boolean;
  /** Cannot be regenerated. Losing it ends something permanently. */
  irrecoverable?: boolean;
  /** The vault's own key: never stored inside the vault it opens. */
  neverStore?: boolean;
  /** Set false for a value the login sync must not copy out of the environment. */
  syncFromEnvironment?: boolean;
  /**
   * Read by an operator's shell or a script, never by the running app. "Missing" on the panel is
   * the right state for one of these, so the row says so instead of reading as a broken key - a
   * red missing badge on a key that is missing on purpose is how a healthy panel starts looking ill.
   */
  operatorOnly?: boolean;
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
  { id: "ops", label: "التشغيل والفحص الآلي" },
  { id: "android", label: "نشر تطبيق أندرويد" },
];

export const SECRET_REGISTRY: SecretDefinition[] = [
  {
    key: "SUPABASE_URL",
    label: "عنوان قاعدة البيانات",
    group: "supabase",
    description: "عنوان مشروع سوبابيس الذي يقرأ منه الموقع ويكتب. يُقرأ قبل الخزنة، فيلزم وجوده في بيئة الاستضافة أيضًا.",
    required: true,
    testable: true,
    bootstrap: true,
  },
  {
    key: "NEXT_PUBLIC_SUPABASE_URL",
    label: "عنوان قاعدة البيانات للمتصفح",
    group: "supabase",
    description: "نفس العنوان، ويُدمج في حزمة المتصفح وقت البناء.",
    required: true,
    testable: true,
    publicAtBuild: true,
    bootstrap: true,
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
    description: "مفتاح الخادم الكامل، وهو أيضًا ما يفتح النسخة المختومة من مفتاح الخزنة. لا يظهر في المتصفح أبدًا.",
    required: true,
    testable: true,
    bootstrap: true,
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
    // The test reads the project from the Pages API, so a 403 is the token's scope and a 404 is the
    // name. Saying which is which here is the difference between a five-minute fix and an afternoon
    // spent renaming a project that was named correctly all along.
    description:
      "اسم مشروع Cloudflare Pages الذي يُنشر عليه الموقع. اختباره يقرأ المشروع من Pages API، " +
      "فيحتاج التوكن صلاحية Pages:Read؛ والفرق بين الخطأين هو التشخيص: HTTP 403 يعني أن الصلاحية " +
      "ناقصة في التوكن وليس أن الاسم خطأ، وHTTP 404 هو الاسم الخطأ.",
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
    key: "FACEBOOK_LOGIN_CONFIG_ID",
    label: "معرّف تكوين تسجيل الدخول لفيسبوك",
    group: "social",
    description: "تطبيق Meta من نوع Business يسجّل الدخول عبر تكوين مسمّى: يُرسل هذا المعرّف كـ config_id بدلًا من scope، وهو ما يمنح التطبيق أصول الصفحة. بدونه تُمنح الصلاحيات وحدها ولا تعود أي صفحة.",
    required: false,
    testable: false,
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
  {
    key: "SUPABASE_DB_URL",
    label: "رابط قاعدة البيانات المباشر",
    group: "supabase",
    description: "يستخدمه الترحيل والنسخ الاحتياطي وسحب أرقام الاستهلاك. بدونه لا تُطبَّق أي ترحيلات ولا نسخة احتياطية.",
    required: false,
    testable: false,
  },
  {
    key: "SUPABASE_ACCESS_TOKEN",
    label: "توكن وصول سوبابيس",
    group: "supabase",
    description: "توكن حساب سوبابيس الشخصي، يستخدمه سكربت النسخ الاحتياطي.",
    required: false,
    testable: false,
  },
  {
    key: "SUPABASE_SERVICE_KEY",
    label: "اسم بديل لمفتاح الخدمة",
    group: "supabase",
    description: "الاسم القديم الذي تقرأه بعض سكربتات الفحص. نفس قيمة مفتاح الخدمة.",
    required: false,
    testable: false,
  },
  {
    key: "SUPABASE_PUBLIC_KEY",
    label: "اسم بديل للمفتاح العام",
    group: "supabase",
    description: "الاسم القديم للمفتاح العام في سكربتات التصدير.",
    required: false,
    testable: false,
  },
  {
    key: "EDGE_CI_BYPASS_TOKEN",
    label: "توكن تجاوز حماية الحافة",
    group: "cloudflare",
    description: "يستخدمه سكربت ضبط حماية الحافة ليتجاوز حدود الطلبات أثناء التطبيق.",
    required: false,
    testable: false,
    operatorOnly: true,
  },
  {
    key: "ZIKR_SECRETS_KEY",
    label: "مفتاح الخزنة نفسه",
    group: "site",
    description:
      "المفتاح الذي تُشفَّر به كل القيم. لا يُحفظ داخل الخزنة التي يفتحها، وتُحفظ نسخة مختومة منه في قاعدة البيانات حتى لا يضيع بتغيير الاستضافة.",
    required: false,
    testable: false,
    bootstrap: true,
    neverStore: true,
    syncFromEnvironment: false,
  },
  {
    key: "ZIKR_CI_SMOKE_TOKEN",
    label: "توكن فحص النشر",
    group: "ops",
    description: "يمرر طلبات الفحص الآلي بعد النشر عبر حماية الحافة.",
    required: false,
    testable: false,
  },
  {
    key: "ADMIN_HEALTH_TOKEN",
    label: "توكن فحص صحة البيانات",
    group: "ops",
    description: "يحمي مسار فحص صحة البيانات في لوحة الإدارة.",
    required: false,
    testable: false,
  },
  {
    key: "TIKTOK_CLIENT_KEY",
    label: "معرّف تطبيق تيك توك",
    group: "social",
    description: "معرّف تطبيق تيك توك لربط الحساب والنشر.",
    required: false,
    testable: false,
  },
  {
    key: "TIKTOK_CLIENT_SECRET",
    label: "سر تطبيق تيك توك",
    group: "social",
    description: "سر تطبيق تيك توك. بدونه لا يكتمل الربط ولا يتحقق الويبهوك.",
    required: false,
    testable: false,
  },
  {
    key: "GITHUB_PAT",
    label: "توكن جيتهاب الشخصي",
    group: "publishing",
    description: "اسم بديل يقرأه مشغّل سير العمل عندما يكون توكن الإرسال فارغًا.",
    required: false,
    testable: true,
  },
  {
    key: "GH_DISPATCH_TOKEN",
    label: "اسم بديل لتوكن الإرسال",
    group: "publishing",
    description: "اسم ثالث لنفس توكن تشغيل سير العمل على جيتهاب.",
    required: false,
    testable: true,
  },
  {
    key: "GH_TOKEN",
    label: "اسم بديل آخر لتوكن جيتهاب",
    group: "publishing",
    description: "يقرأه سكربت الإصدار وسكربت المهام.",
    required: false,
    testable: true,
  },
  {
    key: "RESEND_API_KEY",
    label: "مفتاح Resend للبريد",
    group: "ops",
    description: "يرسل تنبيهات الطابور والتعثر إلى بريدك. بدونه تصل التنبيهات إلى الويبهوك فقط إن وُجد.",
    required: false,
    testable: false,
  },
  {
    key: "RESEND_FROM_EMAIL",
    label: "مرسل تنبيهات البريد",
    group: "ops",
    description: "العنوان الذي تُرسل منه تنبيهات التشغيل.",
    required: false,
    testable: false,
  },
  {
    key: "ADMIN_QUEUE_ALERT_WEBHOOK_URL",
    label: "ويبهوك تنبيهات الطابور",
    group: "ops",
    description: "عنوان يُستدعى عند تعثر عنصر في طابور النشر أو الفيديو.",
    required: false,
    testable: false,
  },
  {
    key: "ADMIN_QUEUE_ALERT_WEBHOOK_SECRET",
    label: "سر ويبهوك تنبيهات الطابور",
    group: "ops",
    description: "يوقّع جسم التنبيه حتى يتحقق المستقبل من مصدره.",
    required: false,
    testable: false,
  },
  {
    key: "ADMIN_QUEUE_ALERT_EMAIL_TO",
    label: "بريد تنبيهات الطابور",
    group: "ops",
    description: "العنوان الذي تصل عليه تنبيهات الطابور.",
    required: false,
    testable: false,
  },
  {
    key: "ADMIN_QUEUE_ALERT_EMAIL_FROM",
    label: "مرسل تنبيهات الطابور",
    group: "ops",
    description: "العنوان الذي تُرسل منه تنبيهات الطابور.",
    required: false,
    testable: false,
  },
  {
    key: "ADMIN_ALERT_WEBHOOK_URL",
    label: "ويبهوك التنبيهات العام",
    group: "ops",
    description: "الاسم القديم لويبهوك التنبيهات، ما زال مقروءًا.",
    required: false,
    testable: false,
  },
  {
    key: "ADMIN_ALERT_EMAIL_TO",
    label: "بريد التنبيهات العام",
    group: "ops",
    description: "الاسم القديم لبريد التنبيهات، ما زال مقروءًا.",
    required: false,
    testable: false,
  },
  {
    key: "NETLIFY_AUTH_TOKEN",
    label: "توكن Netlify",
    group: "ops",
    description: "يستخدمه سير عمل النشر على Netlify إن كان ما زال مستخدمًا.",
    required: false,
    testable: false,
  },
  {
    key: "NETLIFY_SITE_ID",
    label: "معرّف موقع Netlify",
    group: "ops",
    description: "معرّف الموقع على Netlify.",
    required: false,
    testable: false,
  },
  {
    key: "SMOKE_TEST_EMAIL",
    label: "بريد حساب الفحص",
    group: "ops",
    description: "حساب يستخدمه الفحص بعد النشر لتجربة تسجيل الدخول.",
    required: false,
    testable: false,
  },
  {
    key: "SMOKE_TEST_PASSWORD",
    label: "كلمة مرور حساب الفحص",
    group: "ops",
    description: "كلمة مرور حساب الفحص. بدونها لا يُختبر تسجيل الدخول بعد النشر.",
    required: false,
    testable: false,
  },
  {
    key: "ANDROID_RELEASE_KEYSTORE_BASE64",
    label: "مخزن مفاتيح أندرويد",
    group: "android",
    description: "ملف التوقيع نفسه بصيغة base64. لا يمكن إعادة توليده: ضياعه ينهي القدرة على تحديث التطبيق على Google Play.",
    required: false,
    testable: false,
    irrecoverable: true,
  },
  {
    key: "ANDROID_RELEASE_KEYSTORE_PASSWORD",
    label: "كلمة مرور مخزن المفاتيح",
    group: "android",
    description: "كلمة مرور ملف التوقيع. لا يمكن إعادة توليدها.",
    required: false,
    testable: false,
    irrecoverable: true,
  },
  {
    key: "ANDROID_RELEASE_KEY_PASSWORD",
    label: "كلمة مرور مفتاح الإصدار",
    group: "android",
    description: "كلمة مرور مفتاح التوقيع داخل المخزن.",
    required: false,
    testable: false,
    irrecoverable: true,
  },
  {
    key: "ANDROID_RELEASE_KEY_ALIAS",
    label: "اسم مفتاح الإصدار",
    group: "android",
    description: "اسم المفتاح داخل مخزن المفاتيح.",
    required: false,
    testable: false,
    irrecoverable: true,
  },
  {
    key: "ANDROID_RELEASE_TAG_GPG_PRIVATE_KEY",
    label: "مفتاح GPG لوسم الإصدار",
    group: "android",
    description: "يوقّع وسم الإصدار. بدونه لا يُنشر الوسم الموقّع.",
    required: false,
    testable: false,
    irrecoverable: true,
  },
  {
    key: "ANDROID_RELEASE_TAG_GPG_PASSPHRASE",
    label: "عبارة مرور مفتاح GPG",
    group: "android",
    description: "عبارة مرور مفتاح التوقيع.",
    required: false,
    testable: false,
    irrecoverable: true,
  },
];

export function getSecretDefinition(key: string): SecretDefinition | undefined {
  return SECRET_REGISTRY.find((entry) => entry.key === key);
}

type SecretGroupView = { id: SecretGroup; label: string; entries: SecretDefinition[] };

let grouped: SecretGroupView[] | null = null;

/**
 * The registry grouped for display. A pure function of two static lists: the answer cannot change
 * between requests, so it is computed once per isolate instead of eleven filters over seventy-five
 * entries on every render. Callers read the result; nothing mutates it.
 */
export function secretsByGroup(): SecretGroupView[] {
  if (!grouped) {
    grouped = SECRET_GROUPS.map((group) => ({
      ...group,
      entries: SECRET_REGISTRY.filter((entry) => entry.group === group.id),
    })).filter((group) => group.entries.length > 0);
  }
  return grouped;
}
