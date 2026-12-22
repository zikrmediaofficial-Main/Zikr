# مصفوفة صلاحيات واجهات Admin API — 15 نوفمبر 2026

هذه المصفوفة هي المرجع التنفيذي لصلاحيات معالجات HTTP في `src/app/api/admin`. يجب أن يتطابق كل مسار وطريقة HTTP مع الصلاحيات المدرجة حرفيًا. لا تكفي صلاحية عامة أو صلاحية أعلى غير لازمة بدلًا منها.

| الطريقة | المسار | الصلاحية الخادمية |
|---|---|---|
| GET | `/api/admin/analytics` | `analytics.read` |
| GET | `/api/admin/analytics/ga4/callback` | `analytics.read` |
| GET | `/api/admin/analytics/ga4/connect` | `analytics.read` |
| GET | `/api/admin/cloudinary/image` | رفض صريح 405 دون صلاحية أو أثر جانبي |
| POST | `/api/admin/cloudinary/image` | `media.manage` |
| GET | `/api/admin/content` | `content.manage` |
| GET | `/api/admin/data-health` | بدون صلاحية |
| GET | `/api/admin/media` | `media.manage` |
| PATCH | `/api/admin/media` | `media.manage` |
| POST | `/api/admin/media` | `media.manage` |
| GET | `/api/admin/overview` | `dashboard.view` |
| POST | `/api/admin/page-view` | `admin.access` — records the current admin route after removing query strings and fragments; it is write-only telemetry, not analytics data access. The exception to manage-on-write is deliberate: the caller is the admin layout's own tracker on every admin page, so requiring manage would 403 a reader's own page views |
| POST | `/api/admin/secrets/export` | `settings.manage` — ينزّل نسخة نصية من كل المفاتيح؛ يشترط تأكيد الهوية بكلمة المرور أو تسجيل دخول خلال خمس دقائق قبل كل تصدير، ولا يُخزَّن الملف على الخادم |
| GET | `/api/admin/sections` | `sections.manage` |
| POST | `/api/admin/sections` | `sections.manage` |
| DELETE | `/api/admin/site-audio` | `audio.manage` |
| GET | `/api/admin/site-audio` | `audio.manage` |
| PATCH | `/api/admin/site-audio` | `audio.manage` |
| POST | `/api/admin/site-audio` | `audio.manage` |
| POST | `/api/admin/site-audio/upload` | `audio.manage` |
| GET | `/api/admin/social` | `social.read` — queue and connection management |
| POST | `/api/admin/social` | `social.manage` + `social.publish` — step-up required for sensitive actions |
| GET | `/api/admin/social/facebook/callback` | `social.read`, `social.publish` — validates OAuth state and stores the verified Page credential only; it never resumes queued posts |
| GET | `/api/admin/social/facebook/connect` | `social.read`, `social.publish` — Page publishing + Insights permissions |
| PATCH | `/api/admin/social/queue/[id]/text` | `social.publish` — correct the title or description of a row that is still queued, with a compare-and-set and one audit row; MFA step-up. The video, the schedule and the targets are refused by name: changing one of those is a re-placement, not an edit. |
| GET | `/api/admin/social/tiktok/connect` | `social.publish` MFA step-up — publishing-capable OAuth |
| GET | `/api/admin/social/written` | `social.read`, `kids.read` — written queue read; the Kids door on this read is `kids.read`. Social-only managers receive only positively classified general posts; unknown legacy rows are hidden. |
| POST | `/api/admin/social/written` | `social.manage` + `social.publish` — MFA step-up before generation dispatch; `kids.manage` is conditional for explicit Kids or auto source selection |
| GET | `/api/admin/social/youtube/callback` | `social.read`, `social.publish` — validates upload/read scopes and stores the publishing refresh token |
| GET | `/api/admin/social/youtube/connect` | `social.read`, `social.publish` — publishing-capable OAuth |
| GET | `/api/admin/video-clips` | `video.read` |
| PATCH | `/api/admin/video-clips` | `video.manage` — MFA step-up; approve or retire only |
| POST | `/api/admin/video-clips` | `video.manage` — MFA step-up; clip is created pending |
| DELETE | `/api/admin/video-generation` | `video.delete` |
| GET | `/api/admin/video-generation` | `video.read`, `kids.read` |
| PATCH | `/api/admin/video-generation` | `video.manage`; `kids.manage` for Kids approval only; `security.manage` for the owner-only manual override — external publish retry returns HTTP 410 |
| POST | `/api/admin/video-generation/narration-upload` | `video.manage` |
| GET | `/api/admin/video-generation/prophet-candidates` | `video.read` |
| GET | `/api/admin/video-generation/sources` | `video.read`, `kids.read` |
| GET | `/api/admin/video-purge` | `video.delete` — dry-run preview only |
| POST | `/api/admin/video-purge` | `video.delete` — MFA step-up before destructive cleanup |
| GET | `/api/admin/video/audio-defaults` | `video.read` |
| POST | `/api/admin/video/audio-defaults` | `video.manage` |
| GET | `/api/admin/video/automation-defaults` | `video.read` |
| POST | `/api/admin/video/automation-defaults` | `video.manage` |
| GET | `/api/admin/video/look-defaults` | `video.read` |
| POST | `/api/admin/video/look-defaults` | `video.manage` |
| GET | `/api/admin/video/manual-episode` | `video.manage` (step-up) + `social.publish`; reports placement state, which is publishing state |
| POST | `/api/admin/video/manual-episode` | `video.manage` (step-up) + `social.publish`; places a finished handmade film and writes the queue row the publishers act on |
| POST | `/api/admin/video/programme-day` | `video.manage` |
| GET | `/api/admin/video/publish-defaults` | `video.read` |
| POST | `/api/admin/video/publish-defaults` | `video.manage` |
| POST | `/api/admin/video/requests/[id]/master` | `video.manage` (step-up); replaces the file a request points at and withdraws its review |
| POST | `/api/admin/video/slots` | `video.manage` (step-up); edits a publish slot, reason required, 503 while the slots migration is unapplied |
| POST | `/api/admin/video/switches` | `video.manage` (step-up); flips the automation or auto-publish switch, reason required |
| GET | `/api/admin/video/templates` | `video.read`, `kids.read` |
| POST | `/api/admin/video/templates` | `video.manage`, `kids.manage` (Kids templates only) |
| PATCH | `/api/admin/video/types/[slug]` | `video.manage` |
| GET | `/api/admin/videos` | `video.read`, `kids.read` |
| DELETE | `/api/admin/videos/[id]` | `video.delete`؛ و`kids.manage` إضافية لطلبات الأطفال؛ و`security.manage` للحذف الإجباري من المالك |
| GET | `/api/admin/videos/[id]` | `video.read`, `kids.read` |
| PATCH | `/api/admin/videos/[id]` | `video.manage`; `kids.manage` for Kids audience only |
| POST | `/api/admin/videos/[id]/project-copy` | `video.delete` MFA step-up؛ و`kids.manage` إضافية لطلبات الأطفال — حذف نسخة ZIKR فقط مع الحفاظ على المنشورات الخارجية |
| POST | `/api/admin/videos/[id]/retry` | `video.manage`; `kids.manage` for Kids audience only |
| POST | `/api/admin/videos/create` | `video.manage`, `kids.manage` (Kids audience only) |
| POST | `/api/admin/videos/promo-render` | `video.manage` |
| GET | `/api/admin/videos/upload` | رفض صريح 405 دون صلاحية أو أثر جانبي |
| POST | `/api/admin/videos/upload` | `video.manage` |
| POST | `/api/admin/youtube-facebook/register-media` | `media.manage` — retired, HTTP 410 |
| POST | `/api/admin/youtube-facebook/upload-url` | `media.manage` — retired, HTTP 410 |

## ثوابت إضافية

- استجابة GET `/api/admin/overview` لا تعيد إجماليات جداول متعددة المجالات أو طابور النشر الاجتماعي الخارجي المتقاعد؛ لا تُضمّن أعداد طابور توليد الفيديو إلا لمن يملك `video.manage`، بينما تظل صلاحية دخول المسار نفسها `dashboard.view`.

- مسارات OAuth الخاصة بـFacebook وYouTube ومسارات إدارة طابور النشر الاجتماعي فعّالة ومحمية بالصلاحيات المدرجة أعلاه؛ عمليات النشر/التوليد الحساسة تتطلب `social.publish` مع MFA step-up.
- بدء OAuth الخاص بـFacebook يتطلب `social.manage` و`social.publish` مع MFA step-up. Callback يتحقق من state ويحفظ اعتماد الصفحة فقط؛ لا يعيد فتح عناصر الطابور ولا يطلق النشر. اعتماد توكن الخادم يتحقق من التوكن ويحفظه فقط، ولا يستأنف الطابور. استئناف العناصر المحجوبة حصريًا عبر `release_auth_blocked_queue` داخل POST `/api/admin/social`، ويتطلب `social.publish` وMFA وتأكيدًا صريحًا والتحقق من اتصال الصفحة؛ ولا يعيد إلا العناصر التي تقع ضمن `SOCIAL_PUBLISH_AFTER`، وتظل العناصر التاريخية الأقدم محجوبة.
- مسارا استيراد الوسائط القديمان `/api/admin/youtube-facebook/register-media` و`/api/admin/youtube-facebook/upload-url` فقط يعيدان HTTP 410 بعد التحقق من `media.manage`.
- بدء OAuth الخاص بـYouTube يتطلب `social.manage` كحارس للمسار، ثم MFA step-up منفصلًا لصلاحية `social.publish` قبل طلب النطاقات `youtube.upload` و`youtube.readonly` و`yt-analytics.readonly`، مع رفض أي نطاق قادر على حذف الفيديوهات؛ Callback يتحقق من state والنطاقات ويخزن refresh token فقط ولا يطلق النشر. صلاحية النشر تظل منفصلة عن مجرد حفظ الاعتماد.
- إنشاء فيديو موجّه للأطفال عبر POST `/api/admin/videos/create` يتطلب `video.manage` مع MFA step-up و`kids.manage`؛ إنشاء الفيديو العام يظل تحت `video.manage` فقط.
- نشر الفيديو داخل موقع ZIKR يستخدم `content_publish_queue` و`video.manage`، ولا يحتاج صلاحيات النشر الاجتماعي.
- إعادة محاولة النشر الخارجي للفيديو متوقفة وتعيد HTTP 410.
- حذف طلب فيديو أو سجل فيديو يحتاج `video.delete`، وليس `video.manage` وحدها؛ وحذف طلب أطفال يحتاج `kids.manage` أيضًا من المدير نفسه.
- رفع الوسائط أو طلب رابط رفع يحتاج صلاحية مجال الوسائط أو الفيديو بحسب نوع الأصل.
- جميع عمليات التعديل والإرسال الحساسة تسجل Audit وفق عقود الخدمة؛ استثناءات القراءة و405 لا تنشئ أحداثًا وهمية.
- فاحص `scripts/verify-admin-api-guards.mjs` يتحقق من وجود الحارس قبل العمل المحمي، ويقارن قائمة الصلاحيات الفعلية بالمصفوفة أعلاه لكل معالج. أي مسار جديد يحتاج إضافة واعتماد سجل صريح قبل اجتياز Quality Gate.
- صلاحيات العناصر الظاهرة في التنقل لا تُعد بديلًا عن الحارس الخادمي، ولا تُمنح أي صلاحية بإخفاء/إظهار رابط فقط.

## نطاق الفحص

آخر جرد كامل ناجح على audit PR #320 عند commit الفحص 91c47855d22a20041fabcc20f7539f7f881a7aaa اكتشف 27 ملف API و43 معالج HTTP، منها معالجان GET يرفضان الطريقة صراحةً بـ405. كما اكتشف 14 وحدة Server Actions تضم 30 إجراءً محميًا. أصبح فاحص الصلاحيات يقارن صفوف هذه الوثيقة مباشرةً بالمصفوفة التنفيذية حتى لا تنحرف الوثيقة عن حراس المسارات. لا تتضمن هذه المصفوفة Server Actions؛ تظل خاضعة لفحص AST المنفصل في نفس الأداة.
