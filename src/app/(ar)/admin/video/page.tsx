import { LocaleLink as Link } from "@/components/layout/locale-link";
import { formatAdminDate, formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { getAdminSnapshot } from "@/features/admin/services/platform";

export const dynamic = "force-dynamic";

const modules = [
  { href: "/admin/video/studio", label: "الاستوديو", description: "ست خطوات: النوع، السيناريو، القالب، الصوت، المشهد، الإرسال." },
  { href: "/admin/video/studio?panel=sources", label: "المصادر", description: "مصدر موثوق + نص مقفل + مرجع قابل للتتبع." },
  { href: "/admin/video/studio?panel=scripts", label: "النصوص", description: "فحص الكتابة العربية وقواعد source-lock." },
  { href: "/admin/video/studio?panel=voices", label: "الأصوات", description: "التلاوة البشرية، ملفات TTS، والخصائص الصوتية." },
  { href: "/admin/video/studio?panel=visuals", label: "المرئيات", description: "مزودات AI، الخلفيات، الحركة والسياسة البصرية." },
  { href: "/admin/video/studio?panel=assets", label: "حقوق الأصول", description: "سجل الأصول المحلية وحقوق النشر لكل أصل." },
  { href: "/admin/video/studio/curated", label: "المحتوى الموثق", description: "آيات وأحاديث وأدعية موثقة جاهزة للاختيار داخل الاستوديو." },
  { href: "/admin/video/clips", label: "المقاطع الجاهزة", description: "مكتبة اللقطات المعتمدة التي يختار منها الاستوديو مشهده." },
  { href: "/admin/video/templates", label: "القوالب", description: "إصدارات FFmpeg ودقات الإخراج." },
  { href: "/admin/video/qa", label: "الجودة", description: "فحص المصدر، الصوت، المدة، الترميز والنتيجة النهائية." },
  { href: "/admin/video/performance", label: "الأداء", description: "متوسط المشاهدات لكل نوع افتتاحية (تجربة الهوك)." },
  { href: "/admin/video/requests", label: "الطابور", description: "طلبات الانتظار والمعالجة وإعادة المحاولة." },
  { href: "/admin/memory", label: "الذاكرة", description: "ملفات الفيديو المولّدة وذاكرة ملفات الموقع." },
  { href: "/admin/automation", label: "الأتمتة", description: "الهدف اليومي، AI، المدة، التشغيل العاجل والجدولة." },
] as const;

export default async function VideoFactoryDashboardPage() {
  await requireAdminPermission("video.manage");
  const snapshot = await getAdminSnapshot();

  const videoPending =
    snapshot.queues.videoPending === null || snapshot.queues.videoProcessing === null
      ? null
      : snapshot.queues.videoPending + snapshot.queues.videoProcessing;
  const videoFailures = snapshot.queues.videoFailed;
  const metricValue = (key: string) => snapshot.metrics.find((metric) => metric.key === key)?.value ?? null;

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-3">
        <p className="text-xs tracking-[0.22em] text-ink-faint">ZIKR VIDEO OPERATIONS</p>
        <h1 className="text-3xl font-bold text-brand-gold md:text-4xl">مركز الفيديو والإنتاج</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          لوحة إنتاج موحدة تربط المصدر الموثق بالنص والصوت والمشهد والرندر وضبط الجودة والحفظ داخل ZIKR، بدون مسارات متنافسة أو جدولة مكررة.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["طلبات الفيديو النشطة", videoPending, videoFailures === null ? "تعذر قراءة الطابور" : videoFailures ? "يوجد فشل يحتاج مراجعة" : "لا يوجد فشل مرئي", videoFailures ? "danger" : videoFailures === null ? "neutral" : "success"],
          ["التشغيل الداخلي", videoPending === null ? null : "متاح", "التوليد داخل ZIKR، ثم النشر للموقع والمنصات بعد اجتياز QA", "neutral"],
          ["المسودات والمراجعة", metricValue("drafts"), "محتوى يحتاج قرارًا تحريريًا", "warning"],
          ["تدقيق الإدارة", metricValue("auditFailures"), "آخر 12 عملية مدققة", "neutral"],
        ].map(([label, value, note, tone]) => (
          <div key={String(label)} className={`rounded-2xl border p-5 ${
            tone === "danger"
              ? "border-red-400/20 bg-red-500/5"
              : tone === "warning"
                ? "border-amber-300/15 bg-amber-300/5"
                : "border-brand-gold/10 bg-black/15"
          }`}>
            <p className="text-xs text-brand-cream/40">{label}</p>
            <p className="mt-2 text-3xl font-bold text-brand-gold">{typeof value === "number" ? value.toLocaleString("ar-EG-u-nu-latn") : typeof value === "string" ? value : "غير متاح"}</p>
            <p className="mt-1 text-xs text-ink-faint">{note}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-brand-gold">اعتماد الفيديو يدويًا</h2>
            <p className="mt-1 text-sm leading-7 text-brand-cream/55">راجع الفيديو المكتمل، أكمل فحوص المصدر والصوت والصورة والترجمة والحقوق، ثم اعتمده للنشر. لا يُعتمد أي فيديو تلقائيًا من هذا الزر.</p>
          </div>
          <Link href="/admin/video/requests?filter=review" className="rounded-xl bg-brand-gold px-5 py-2.5 text-sm font-bold text-black hover:opacity-90">اعتماد</Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map((module) => (
          <Link
            key={module.href}
            href={module.href}
            className="group rounded-2xl border border-brand-gold/10 bg-black/15 p-5 transition hover:border-brand-gold/25 hover:bg-brand-gold/5"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-bold text-brand-gold">{module.label}</h2>
              <span className="text-xs text-brand-gold/40 transition group-hover:text-brand-gold">فتح ←</span>
            </div>
            <p className="mt-2 text-sm leading-7 text-brand-cream/50">{module.description}</p>
          </Link>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Link href="/admin/video/studio" className="rounded-2xl border border-emerald-400/15 bg-emerald-400/5 p-5 hover:border-emerald-400/30">
          <p className="text-xs text-emerald-200/55">Production Studio</p>
          <h2 className="mt-1 font-semibold text-brand-gold">استوديو إنشاء الفيديو</h2>
          <p className="mt-2 text-sm leading-6 text-brand-cream/50">اختيار مصدر، إنشاء طلب، وتوليد فيديو source-locked.</p>
        </Link>
        <Link href="/admin/video/qa" className="rounded-2xl border border-sky-400/15 bg-sky-400/5 p-5 hover:border-sky-400/30">
          <p className="text-xs text-sky-200/55">Quality Gate</p>
          <h2 className="mt-1 font-semibold text-brand-gold">بوابة الجودة</h2>
          <p className="mt-2 text-sm leading-6 text-brand-cream/50">لا يمر أي فيديو صامت أو غير صالح أو خارج مواصفات الإخراج.</p>
        </Link>
        <Link href="/admin/automation" className="rounded-2xl border border-brand-gold/10 bg-black/10 p-5 hover:border-brand-gold/25">
          <p className="text-xs text-ink-faint">Operations</p>
          <h2 className="mt-1 font-semibold text-brand-gold">مركز الأتمتة</h2>
          <p className="mt-2 text-sm leading-6 text-brand-cream/50">الهدف اليومي، محاولات AI، مدة الفيديو، Run Now والنشر الداخلي للموقع.</p>
        </Link>
      </section>

      <p className="text-xs text-brand-cream/25">آخر تحديث للبيانات: {formatAdminDateTime(snapshot.generatedAt)}</p>
    </Container>
  );
}
