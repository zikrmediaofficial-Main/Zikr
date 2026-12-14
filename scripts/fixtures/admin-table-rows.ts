// Row fixtures for the admin tables, in the repo so a check can read them.
//
// The preview render and the tests read the same rows, and every column that can hold a slug,
// an id or a permission carries a long value. That is deliberate: an empty fixture and a short
// one both pass a layout that a real value breaks, which is how five tables were measured clean
// against their empty states.
export const contentRelationRows = [
  {
    id: "r1",
    source_type: "article",
    source_slug: "virtues-of-dhikr-in-the-morning-and-evening-with-commentary",
    target_type: "occasion",
    target_slug: "the-night-of-power-and-the-last-ten-nights-of-ramadan",
    relation_kind: "related",
    weight: 10,
    is_published: true,
  },
  { id: "r2", source_type: "dhikr", source_slug: "subhanallah", target_type: "article", target_slug: "morning-adhkar", relation_kind: "related", weight: 5, is_published: true },
  { id: "r3", source_type: "story", source_slug: "bilal-adhan", target_type: "video", target_slug: "fajr-lecture", relation_kind: "related", weight: 2, is_published: false },
];

export const adminAuditEventRows = [
  { id: "1", action: "admin.video_audio_defaults.saved", permission: "video.manage", resource_type: "admin_settings", resource_id: "defaults", outcome: "success", request_id: "req-9f21c4", metadata: { changed: ["tts_voice"] }, created_at: "2026-12-12T19:12:00.000Z", actor_user_id: "fixture-user" },
  { id: "2", action: "social.queue.publish_now", permission: "social.publish", resource_type: "social_publish_queue", resource_id: "q-1042", outcome: "success", request_id: "req-7a03be", metadata: { platform: "facebook" }, created_at: "2026-12-12T18:40:00.000Z", actor_user_id: "fixture-user" },
  { id: "3", action: "admin.secrets.update", permission: "settings.manage", resource_type: "admin_settings", resource_id: "GA4_PROPERTY_ID", outcome: "denied", request_id: "req-51dd12", metadata: {}, created_at: "2026-12-12T17:02:00.000Z", actor_user_id: "fixture-user" },
];

export const occasionRows = [
  {
    id: "o1",
    slug: "ramadan",
    title_ar: "شهر رمضان المبارك",
    hijri_month: 9,
    hijri_day: 1,
    gregorian_date: null,
    recurrence: "hijri",
    gregorian_month: null,
    gregorian_day: null,
    weekday: null,
    hijri_day_start: null,
    hijri_day_end: null,
    is_published: true,
    sort_order: 1,
    occasion_reminders: [{ id: "rm1", days_before: 3, title_ar: "بعد ثلاثة أيام يبدأ شهر رمضان المبارك", is_enabled: true }],
  },
  {
    id: "o2",
    slug: "the-night-of-power-and-the-last-ten-nights",
    title_ar: "ليلة القدر والعشر الأواخر",
    hijri_month: 9,
    hijri_day: 27,
    gregorian_date: null,
    recurrence: "hijri",
    gregorian_month: null,
    gregorian_day: null,
    weekday: null,
    hijri_day_start: 21,
    hijri_day_end: 30,
    is_published: false,
    sort_order: 2,
    occasion_reminders: [],
  },
];

export const occasionReminderRows = [
  { id: "rm1", occasion_id: "o1", days_before: 3, title_ar: "بعد ثلاثة أيام يبدأ شهر رمضان المبارك", is_enabled: true },
];

export const contentSourceRows = [
  {
    id: "s1",
    name_ar: "مجمع الملك فهد لطباعة المصحف الشريف",
    name_en: "King Fahd Complex for the Printing of the Holy Quran",
    source_type: "quran",
    url: "https://qurancomplex.gov.sa/en/kfgqpc-quran-uthmani/",
    license: "royalty-free",
    attribution: "King Fahd Complex",
    authority_level: 5,
    verified: true,
    notes: null,
    updated_at: "2026-12-12T18:10:00.000Z",
  },
  { id: "s2", name_ar: "موسوعة الحديث", name_en: "Hadith Encyclopaedia", source_type: "hadith", url: "https://example.org/hadith-corpus-index", license: "CC BY 4.0", attribution: "editorial board", authority_level: 3, verified: false, notes: null, updated_at: "2026-12-11T09:05:00.000Z" },
];

export const contentLibraryRows = [
  { id: "c1", title_ar: "فضل الذكر في الصباح والمساء", title_en: "The virtue of morning and evening dhikr", content_type: "article", category: "adhkar", review_status: "editorial_review", published: false, source_id: "s1", updated_at: "2026-12-12T20:15:00.000Z", author_name: "هيئة التحرير", reviewer_name: "د. أحمد" },
  { id: "c2", title_ar: "أحكام الصيام للمبتدئين", title_en: null, content_type: "article", category: "fiqh", review_status: "approved", published: false, source_id: null, updated_at: "2026-12-12T18:40:00.000Z", author_name: "هيئة التحرير", reviewer_name: "د. سارة" },
  { id: "c3", title_ar: "سيرة النبي ﷺ: الغزوات", title_en: "Seerah: the battles", content_type: "lesson", category: "seerah", review_status: "approved", published: true, source_id: "s2", updated_at: "2026-12-11T09:20:00.000Z", author_name: "هيئة التحرير", reviewer_name: "د. أحمد" },
];

export const kidsGameRows = [
  { id: "g1", slug: "zikr-runner", title_ar: "عدّاء الذكر", title_en: "Zikr Runner", genre: "runner", age_min: 6, age_max: 10, difficulty: "سهل", engine: "phaser", published: true, featured: true, order_index: 1, reward_xp: 40 },
  { id: "g2", slug: "wudu-challenge", title_ar: "تحدي الوضوء", title_en: "Wudu Challenge", genre: "quiz", age_min: 5, age_max: 9, difficulty: "سهل", engine: "react", published: true, featured: false, order_index: 2, reward_xp: 30 },
  { id: "g3", slug: "letter-lab", title_ar: "معمل الحروف", title_en: "Letter Lab", genre: "letters", age_min: 4, age_max: 7, difficulty: "سهل", engine: "react", published: false, featured: false, order_index: 3, reward_xp: 20 },
];

export const kidsLevelRows = [
  { id: "l1", game_id: "g1", level_no: 12, title_ar: "ترتيب أركان الوضوء بالتسلسل الصحيح مع التلميحات", title_en: "Ordering the ablution steps with hints", mechanic: "drag_and_drop_matching", difficulty: "سهل", reward_xp: 45, published: true, updated_at: "2026-12-12T21:05:00.000Z" },
  { id: "l2", game_id: "g2", level_no: 3, title_ar: "أركان الوضوء", title_en: null, mechanic: "quiz", difficulty: "متوسط", reward_xp: 30, published: true, updated_at: "2026-12-12T18:20:00.000Z" },
  { id: "l3", game_id: "g3", level_no: 7, title_ar: "حروف المد", title_en: "Long vowels", mechanic: "tap_the_letter", difficulty: "سهل", reward_xp: 20, published: false, updated_at: "2026-12-11T10:40:00.000Z" },
  { id: "l4", game_id: "g9", level_no: 1, title_ar: "مستوى بلا لعبة مسجّلة", title_en: "Level without a registered game", mechanic: "sorting", difficulty: "صعب", reward_xp: 60, published: false, updated_at: "2026-12-10T09:15:00.000Z" },
];

export const mediaAssetRows = [
  { id: "m1", title: "خلفية مستوى ترتيب أركان الوضوء", name: "wudu-level-background.png", asset_type: "kids_background", media_type: "image", mime_type: "image/png", size_bytes: 412_672, rights_verified: true, verified_rights: true, metadata: { scope: "kids", game_slug: "wudu-challenge", asset_role: "level_background" } },
  { id: "m2", title: "تعليق صوتي لعدّاد الذكر", name: "zikr-counter-voice.mp3", asset_type: "kids_audio", media_type: "audio", mime_type: "audio/mpeg", size_bytes: 96_256, rights_verified: true, verified_rights: false, metadata: { scope: "kids", game_slug: "zikr-runner", asset_role: "voiceover" } },
  { id: "m3", title: null, name: "letter-lab-tiles.svg", asset_type: "kids_sprite", media_type: "image", mime_type: "image/svg+xml", size_bytes: 28_160, rights_verified: false, verified_rights: false, metadata: { game_id: "g3" } },
  { id: "m4", title: "غلاف مقال عام عن الذكر", name: "dhikr-article-cover.jpg", asset_type: "editorial_cover", media_type: "image", mime_type: "image/jpeg", size_bytes: 204_800, rights_verified: true, verified_rights: true, metadata: { scope: "articles" } },
];

export const kidsContentRows = [
  { id: "k1", title_ar: "قصة النبي نوح والسفينة", title_en: "The story of Nuh and the ark", slug: "nuh-and-the-ark", type: "story", age_group: "6-8", published: true, is_active: true, created_at: "2026-12-01T08:00:00.000Z", updated_at: "2026-12-12T20:30:00.000Z", content_ar: "كان نوح عليه السلام يدعو قومه إلى عبادة الله وحده...", content_en: "Nuh called his people to worship Allah alone...", metadata: { age_appropriate: true } },
  { id: "k2", title_ar: "دعاء دخول المسجد", title_en: "The supplication for entering the mosque", slug: "dua-entering-mosque", type: "prayer", age_group: "3-5", published: true, is_active: true, created_at: "2026-12-02T08:00:00.000Z", updated_at: "2026-12-11T15:10:00.000Z", content_ar: "اللهم افتح لي أبواب رحمتك...", content_en: null, metadata: {} },
  { id: "k3", title_ar: "خطوات الوضوء بالترتيب", title_en: "The steps of wudu in order", slug: "wudu-steps", type: "wudu", age_group: "6-8", published: false, is_active: true, created_at: "2026-12-03T08:00:00.000Z", updated_at: "2026-12-10T11:45:00.000Z", content_ar: "ابدأ بالنية ثم غسل الكفين...", content_en: null, metadata: {} },
  { id: "k4", title_ar: "قصة أصحاب الفيل", title_en: "The people of the elephant", slug: "people-of-the-elephant", type: "story", age_group: "9-12", published: false, is_active: false, created_at: "2026-12-04T08:00:00.000Z", updated_at: "2026-12-09T09:20:00.000Z", content_ar: "ألم تر كيف فعل ربك بأصحاب الفيل...", content_en: null, metadata: { age_appropriate: false } },
];

// The shape /api/admin/media answers with, for the browser-fetching media screen.
export const mediaLibraryRows = [
  { id: "a1", name: "wudu-level-background.png", title: "خلفية مستوى ترتيب أركان الوضوء", media_type: "image", asset_type: "kids", url: "https://res.cloudinary.com/zikr/image/upload/v1734000000/kids/wudu-level-background.png", mime_type: "image/png", size_bytes: 412_672, license: "CC BY 4.0", attribution: "هيئة التحرير", rights_verified: true, verified_rights: true, published: true, source_id: "s1" },
  { id: "a2", name: "zikr-counter-voice.mp3", title: "تعليق صوتي لعدّاد الذكر", media_type: "audio", asset_type: "kids", url: "https://res.cloudinary.com/zikr/video/upload/v1734000100/kids/zikr-counter-voice.mp3", mime_type: "audio/mpeg", size_bytes: 96_256, license: null, attribution: null, rights_verified: true, verified_rights: false, published: false, source_id: null },
  { id: "a3", name: "homepage-hero.webp", title: null, media_type: "image", asset_type: "homepage", url: "https://res.cloudinary.com/zikr/image/upload/v1734000200/homepage/homepage-hero.webp", mime_type: "image/webp", size_bytes: 821_248, license: "مملوك", attribution: "استوديو ذِكر", rights_verified: true, verified_rights: true, published: true, source_id: null },
  { id: "a4", name: "article-cover-dhikr.jpg", title: "غلاف مقال الذكر", media_type: "image", asset_type: "articles", url: "https://res.cloudinary.com/zikr/image/upload/v1734000300/articles/article-cover-dhikr.jpg", mime_type: "image/jpeg", size_bytes: 204_800, license: null, attribution: null, rights_verified: false, verified_rights: false, published: false, source_id: "s2" },
];

// The project explorer's resource list, in the shape the GitHub-backed index returns.
export const omnisResourceRows = [
  { path: "src/app/(ar)/admin/omnis/project/page.tsx", category: "page", size: 5_412 },
  { path: "src/app/api/admin/media/route.ts", category: "api", size: 2_108 },
  { path: "src/features/admin/services/omnis-project-index.ts", category: "service", size: 9_874 },
  { path: "src/features/kids/components/game-runtime/phaser-runner-scene.tsx", category: "component", size: 14_206 },
  { path: "supabase/migrations/20261213190000_quran_ayahs_searchable_normalized_mapped.sql", category: "migration", size: 3_120 },
  { path: "scripts/tests/admin-table-fixtures.test.mjs", category: "test", size: 2_960 },
  { path: ".github/workflows/quality-gate.yml", category: "workflow", size: 4_480 },
];

// The admin users screen reads /rest/v1/profiles; one row is the signed-in fixture account so the
// screen's "this is you" branch renders too.
export const profileRows = [
  { id: "fixture-user", display_name: "حساب تجريبي", email: "fixture@zikr.local", role: "admin", avatar_url: null, created_at: "2026-09-04T09:12:00.000Z", updated_at: "2026-12-12T19:30:00.000Z" },
  { id: "u2", display_name: "محمد عبدالقادر", email: "muhammed.abdulkader@example.com", role: "admin", avatar_url: null, created_at: "2026-10-22T14:05:00.000Z", updated_at: "2026-12-11T08:20:00.000Z" },
  { id: "u3", display_name: "سارة الأحمدي", email: "sara.alahmadi.editorial@example.com", role: "user", avatar_url: null, created_at: "2026-11-02T07:45:00.000Z", updated_at: "2026-12-09T16:10:00.000Z" },
  { id: "u4", display_name: null, email: "unknown.reader@example.com", role: "user", avatar_url: null, created_at: "2026-12-01T21:30:00.000Z", updated_at: "2026-12-01T21:30:00.000Z" },
];

// Video generation requests, for the analytics template-performance table: three scenes, a mix of
// completed, failed and still-running requests, and one scene with no measured duration.
export const videoGenerationRows = [
  { scene: "curated-prophets-portrait", status: "completed", render_duration_ms: 8_400 },
  { scene: "curated-prophets-portrait", status: "completed", render_duration_ms: 9_100 },
  { scene: "curated-prophets-portrait", status: "failed", render_duration_ms: null },
  { scene: "quran-ayah-vertical", status: "completed", render_duration_ms: 12_600 },
  { scene: "quran-ayah-vertical", status: "completed", render_duration_ms: 14_200 },
  { scene: "quran-ayah-vertical", status: "active", render_duration_ms: null },
  { scene: "hadith-card-square", status: "completed", render_duration_ms: 5_300 },
  { scene: "hadith-card-square", status: "failed", render_duration_ms: null },
];

// The content console reads five tables through the Supabase client and the publish queue through
// the request helper. Titles long enough to wrap, one draft, one with no views, and a scheduled
// item, so every branch of the console renders.
export const storyRows = [
  { id: "st1", title: "قصة النبي يوسف عليه السلام من الرؤيا إلى التمكين في مصر", published: true, created_at: "2026-12-01T09:00:00.000Z", updated_at: "2026-12-12T20:15:00.000Z" },
  { id: "st2", title: "قصة أصحاب الكهف", published: false, created_at: "2026-12-05T09:00:00.000Z", updated_at: "2026-12-10T11:30:00.000Z" },
];
export const articleRows = [
  { id: "ar1", title: "فضل الذكر في الصباح والمساء", published: true, views: 1_842, created_at: "2026-11-20T09:00:00.000Z", updated_at: "2026-12-12T18:40:00.000Z" },
  { id: "ar2", title: "أحكام الصيام للمبتدئين", published: true, views: null, created_at: "2026-11-28T09:00:00.000Z", updated_at: "2026-12-09T16:10:00.000Z" },
];
export const competitionRows = [
  { id: "cp1", title: "مسابقة حفظ جزء عم", published: false, created_at: "2026-12-03T09:00:00.000Z", updated_at: "2026-12-08T14:25:00.000Z" },
];
export const memorizationPlanRows = [
  { id: "mp1", title: "خطة حفظ سورة البقرة في ستة أشهر", published: true, created_at: "2026-12-02T09:00:00.000Z", updated_at: "2026-12-11T08:05:00.000Z" },
];
export const pinnedMessageRows = [
  { id: "pm1", title: "تنبيه: مراجعة المحتوى التأسيسي قبل النشر", published: true, created_at: "2026-12-04T09:00:00.000Z", updated_at: "2026-12-07T10:00:00.000Z" },
];
export const contentPublishQueueRows = [
  { id: "q1", content_table: "articles", content_id: "ar2", scheduled_at: "2026-12-14T06:30:00.000Z", status: "queued", updated_at: "2026-12-12T19:00:00.000Z" },
];

/**
 * Admin notifications. Three rows so the screen shows a read row, an unread row with a link, and one
 * with a long body that has to wrap: an empty list renders the empty state and measures nothing.
 */
export const notificationRows = [
  {
    id: "notification-1",
    title: "تجاوز حد Supabase للتخزين",
    body: "بلغ تخزين ملفات Supabase 98% من الحد المجاني. راجع البديل في صفحة ميزانية الخطط المجانية قبل أن يتوقف الرفع.",
    type: "admin",
    read: false,
    metadata: { link: "/admin/free-tier" },
    created_at: "2026-12-13T14:05:00.000Z",
  },
  {
    id: "notification-2",
    title: "فشل نشر فيديو على YouTube",
    body: "رفض YouTube الرفع لأن الملف مكرر على القناة. المنشور نفسه نُشر على Facebook، فلا حاجة لإعادة المحاولة هناك.",
    type: "publishing",
    read: false,
    metadata: { link: "/admin/social" },
    created_at: "2026-12-13T09:40:00.000Z",
  },
  {
    id: "notification-3",
    title: "نسخة احتياطية مكتملة",
    body: "اكتملت النسخة الاحتياطية اليومية لقاعدة البيانات ورفعت إلى التخزين البارد دون أخطاء.",
    type: "system",
    read: true,
    metadata: null,
    created_at: "2026-12-12T23:10:00.000Z",
  },
];

/**
 * مكتبة الأذان: ملف أساسي وبديل، ومسار طويل، وسجل بلا تاريخ تحديث.
 *
 * The branches this exists to render: the primary badge and the alternative badge, a path long
 * enough to need `break-all`, and a row whose `updated_at` is null so the date column is exercised
 * rather than assumed. A page captured with no rows measures nothing.
 */
export const adhanRows = [
  {
    id: "adhan-1",
    title: "أذان المسجد الحرام",
    storage_path: "audio/adhan/haram/2026/adhan-makkah-fajr-full-48khz-stereo-128kbps.mp3",
    mime_type: "audio/mpeg",
    size_bytes: 4812032,
    is_primary: true,
    updated_at: "2026-12-11T04:12:00.000Z",
  },
  {
    id: "adhan-2",
    title: "أذان المدينة المنورة",
    storage_path: "audio/adhan/madinah/2026/adhan-madinah-maghrib.mp3",
    mime_type: "audio/mpeg",
    size_bytes: 2048100,
    is_primary: false,
    updated_at: "2026-12-09T17:44:00.000Z",
  },
  {
    id: "adhan-3",
    title: "أذان مختصر للتنبيه",
    storage_path: "audio/adhan/short/adhan-short-chime.wav",
    mime_type: "audio/wav",
    size_bytes: 96400,
    is_primary: false,
    updated_at: null,
  },
];

/**
 * القراء: قائمة فيها القارئ الإنتاجي، وقارئ بلا اسم، وقارئ بلا رمز.
 *
 * The branches this exists to render: the production reciter highlighted by code, and two rows with
 * no name_ar (the code becomes the title and the card says بدون اسم عربي underneath). The last row
 * keeps a code and loses the name, which is the shape a real catalogue can be in. A reciter with no
 * code at all is deliberately not fixtured: the video factory addresses reciters by code, so that row
 * cannot exist in the catalogue, and the fallback for it is defensive rather than a state to measure.
 */
export const quranReciterRows = [
  { id: "reciter-1", code: "alafasy", name_ar: "مشاري العفاسي" },
  { id: "reciter-2", code: "abdulbasit", name_ar: "عبد الباسط عبد الصمد" },
  { id: "reciter-3", code: "husary", name_ar: "محمود خليل الحصري" },
  { id: "reciter-4", code: "minshawi", name_ar: "محمد صديق المنشاوي" },
  { id: "reciter-5", code: "sudais", name_ar: "عبد الرحمن السديس" },
  { id: "reciter-6", code: "shuraym", name_ar: null },
  { id: "reciter-7", code: "misc", name_ar: null },
  { id: "reciter-8", code: "maher", name_ar: "ماهر المعيقلي" },
];

/**
 * التذكيرات: /admin/reminders يقرأ الجدول reminders، لا occasion_reminders.
 *
 * The page reads `/rest/v1/reminders` while the harness only answered `occasion_reminders`, so every
 * capture of that screen measured an empty sample: the fixture existed, and nothing was wired to it.
 * The rows below carry both enabled states so the counter above the table is not all one value.
 */
export const reminderRows = [
  { id: "reminder-1", type: "prayer", enabled: true, created_at: "2026-12-10T05:10:00.000Z", updated_at: "2026-12-12T19:00:00.000Z" },
  { id: "reminder-2", type: "wird", enabled: true, created_at: "2026-12-09T21:40:00.000Z", updated_at: "2026-12-11T06:30:00.000Z" },
  { id: "reminder-3", type: "fasting", enabled: false, created_at: "2026-12-08T14:20:00.000Z", updated_at: "2026-12-10T15:05:00.000Z" },
];

/**
 * لقطات إحصاءات المنشورات: منصتان، ولقطتان لنفس المنشور حتى يظهر أن الأحدث فقط يُحتسب.
 *
 * The branches this exists to render: two platforms so the grid is not one tile, and a post captured
 * twice so the "latest snapshot per post" rule has something to deduplicate. Without the duplicate the
 * no-double-counting property is invisible in the render.
 */
export const socialInsightRows = [
  { queue_id: "q-1", platform: "facebook", metrics: { views: 1240, likes: 96, comments: 14 }, captured_at: "2026-12-12T09:00:00.000Z" },
  { queue_id: "q-1", platform: "facebook", metrics: { views: 1980, likes: 143, comments: 21 }, captured_at: "2026-12-13T09:00:00.000Z" },
  { queue_id: "q-2", platform: "youtube", metrics: { views: 3410, likes: 220, comments: 38 }, captured_at: "2026-12-13T09:00:00.000Z" },
  { queue_id: "q-3", platform: "youtube", metrics: { views: 860, likes: 51, comments: 9 }, captured_at: "2026-12-11T09:00:00.000Z" },
];

/** اشتراكات الإشعارات، لأن حجم الجمهور يُحسب منها. */
export const pushSubscriptionRows = [
  { platform: "android" },
  { platform: "android" },
  { platform: "ios" },
];

/**
 * صفحات OMNIS المخصصة ونسخها: صفحة منشورة وأخرى مسودة، ونسخة محتوى للمعاينة.
 *
 * The branches this exists to render: a page with a published version and a page that is still a draft,
 * so the list shows both labels, and one version with real blocks so the preview card renders content
 * instead of an empty frame.
 */
export const omnisCustomPageRows = [
  { id: "page-1", slug: "about-us", title: "من نحن", published_version: 3, updated_at: "2026-12-12T18:00:00.000Z" },
  { id: "page-2", slug: "privacy", title: "سياسة الخصوصية", published_version: null, updated_at: "2026-12-11T10:30:00.000Z" },
];

export const omnisCustomPageVersionRows = [
  {
    version: 3,
    blocks: [
      { type: "heading", level: 2, text: "من نحن" },
      { type: "paragraph", text: "ذِكر منصة إدارة ونشر للمحتوى الإسلامي، تعمل بفريق صغير وأدوات تحقق." },
      { type: "callout", text: "هذه معاينة نسخة غير منشورة، وتُحفظ كنسخة جديدة عند كل حفظ." },
      { type: "links", items: [{ label: "القرآن الكريم", href: "/quran" }] },
      { type: "cta", label: "ابدأ الآن", href: "/quran" },
    ],
    created_at: "2026-12-12T17:40:00.000Z",
  },
];

/**
 * حملات الإشعارات: مسودة وواحدة معتمدة.
 *
 * The branches this exists to render: a draft shows the approve/reject pair, an approved campaign
 * shows only cancel, and neither shows a sender because the screen has none.
 */
export const omnisPushCampaignRows = [
  {
    id: "campaign-1",
    title: "تذكير بورد اليوم",
    body: "اقرأ وردك اليومي من القرآن الكريم قبل أن ينتهي اليوم.",
    link: "/quran",
    audience: "all",
    status: "draft",
    created_by: "fixture@zikrlocal",
    approved_by: null,
    approved_at: null,
    created_at: "2026-12-13T20:10:00.000Z",
  },
  {
    id: "campaign-2",
    title: "أذكار الصباح",
    body: "أذكار الصباح متاحة الآن في التطبيق.",
    link: "/adhkar",
    audience: "android",
    status: "approved",
    created_by: "fixture@zikrlocal",
    approved_by: "reviewer@zikrlocal",
    approved_at: "2026-12-12T06:00:00.000Z",
    created_at: "2026-12-11T21:00:00.000Z",
  },
];
