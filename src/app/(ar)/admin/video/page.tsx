import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { formatAdminDate, formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { getAdminSnapshot } from "@/features/admin/services/platform";
import { studioPanelCounts } from "@/features/admin/video-studio/config/studio-groups";
import { createAdminClient } from "@/lib/supabase/server";
import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
import {
  AUTOMATION_SWITCH_KEY,
  AUTOMATION_SWITCH_LABEL,
  readAutomationSwitch,
} from "@/features/admin/video-control/automation-switch";

export const dynamic = "force-dynamic";

const MODULE_LINKS = [
  {
    href: "/admin/video/studio",
    label: "الاستوديو",
    description: "ثلاث مجموعات: التوليد، المكتبة، الضبط. المصادر والنصوص والأصوات والمرئيات والحقوق صارت لوحات داخل الضبط.",
    detail: "",
  },
  {
    href: "/admin/video/plates",
    label: "الصور والخلفيات والقوالب",
    description: "أطباق الخلفية والمشاهد المركّبة منها، وكم فيلماً استخدم كل واحد، وما يلبسه كل نوع محتوى من قالب وعائلة.",
    detail: "استوديو الصور",
  },
  {
    href: "/admin/video/library",
    label: "مكتبة الفيديو",
    description: "كل فيلم منتج، مجموعة بحسب البرنامج، وما هو جاهز للنشر وما لم يُرفع بعد.",
    detail: "أفلام · حالات النشر",
  },
  {
    href: "/admin/video/library?tab=clips",
    label: "المقاطع الجاهزة",
    description: "لقطات معتمدة يختار منها الاستوديو مشهده بدل توليده من جديد.",
    detail: "مكتبة اللقطات",
  },
  {
    href: "/admin/video/library?tab=curated",
    label: "المحتوى الموثق",
    description: "آيات وأحاديث وأدعية موثقة جاهزة للاختيار داخل الاستوديو.",
    detail: "مصدر مقفل",
  },
  {
    href: "/admin/video/requests",
    label: "الطابور",
    description: "طلبات الانتظار والمعالجة وإعادة المحاولة، ومنها اعتماد الفيديو يدويًا.",
    detail: "قائمة الانتظار",
  },
  {
    href: "/admin/video/control-centre",
    label: "مركز التحكم بالنشر",
    description: "حالة النشر الآن، آخر من غيّرها ومتى، والفجوة بين ما رُفع وما لم يُرفع.",
    detail: "النشر",
  },
  {
    href: "/admin/video/quality?tab=checks",
    label: "الجودة",
    description: "فحص المصدر والصوت والصورة والمدة والترميز، ومنها إلى القوالب وأداء الافتتاحيات.",
    detail: "بوابة الجودة",
  },
  {
    href: "/admin/automation",
    label: "الأتمتة",
    description: "الهدف اليومي، محاولات AI، المدة، التشغيل العاجل والجدولة. المكان الوحيد الذي تُكتب فيه هذه الأرقام.",
    detail: "الإعدادات",
  },
] as const;

export const metadata: Metadata = { title: "مركز الفيديو والإنتاج | الأدمن" };

export default async function VideoFactoryDashboardPage() {
  await requireAdminPermission("video.read");
  const snapshot = await getAdminSnapshot();

  // The panel counts are read from the studio's own definition, not typed here: a screen that
  // states how many panels exist has to ask the page that renders them.
  const studioCounts = studioPanelCounts();
  const modules = MODULE_LINKS.map((module) =>
    module.href === "/admin/video/studio"
      ? {
          ...module,
          detail: `${studioCounts.generation} لوحات توليد · ${studioCounts.settings} لوحات ضبط · ${studioCounts.libraryDoors} أبواب مكتبة`,
        }
      : module,
  );

  const videoPending =
    snapshot.queues.videoPending === null || snapshot.queues.videoProcessing === null
      ? null
      : snapshot.queues.videoPending + snapshot.queues.videoProcessing;
  const videoFailures = snapshot.queues.videoFailed;
  const metricValue = (key: string) => snapshot.metrics.find((metric) => metric.key === key)?.value ?? null;

  // One bounded read for the generation switch itself, rather than a guess from the queue counts.
  const automationRead = await createAdminClient()
    .from("admin_settings")
    .select("value")
    .eq("key", AUTOMATION_SWITCH_KEY)
    .limit(1)
    .maybeSingle();
  const automation = readAutomationSwitch(
    automationRead.error
      ? { ok: false, reasonAr: automationRead.error.message }
      : { ok: true, found: automationRead.data !== null, value: automationRead.data?.value },
  );

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <AdminPageHeader
      eyebrow={<>ZIKR VIDEO OPERATIONS</>}
  title="مركز الفيديو والإنتاج"
  description={<>لوحة إنتاج موحدة تربط المصدر الموثق بالنص والصوت والمشهد والرندر وضبط الجودة والحفظ داخل ZIKR، بدون مسارات متنافسة أو جدولة مكررة.</>}
/>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          // One number per tile, and every note says which number it is about. The old row put a count of
          // waiting-and-processing requests over a sentence about failures, so "0" sat above "there is a
          // failure needing review" and the reader had to reconcile two different quantities.
          {
            label: "طلبات الفيديو النشطة",
            value: videoPending,
            note: videoPending === null ? "تعذر قراءة الطابور" : "قيد الانتظار أو المعالجة الآن",
            tone: videoPending === null ? "neutral" : "neutral",
          },
          {
            label: "طلبات فشلت",
            value: videoFailures,
            note: videoFailures === null ? "تعذر قراءة الطابور" : videoFailures > 0 ? "تحتاج مراجعة" : "لا فشل",
            tone: videoFailures === null ? "neutral" : videoFailures > 0 ? "danger" : "success",
          },
          {
            // The switch, not the queue: read from `video_automation_enabled`, the key the scheduler reads.
            label: AUTOMATION_SWITCH_LABEL,
            value: automation.valueAr,
            note: automation.noteAr,
            tone: automation.tone,
          },
          { label: "المسودات والمراجعة", value: metricValue("drafts"), note: "محتوى يحتاج قرارًا تحريريًا", tone: "warning" },
          { label: "تدقيق الإدارة", value: metricValue("auditFailures"), note: "آخر 12 عملية مدققة", tone: "neutral" },
        ].map(({ label, value, note, tone }) => (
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
            <p className="mt-1 text-sm leading-7 text-brand-cream/55">
              راجع الفيديو المكتمل وأكمل فحوص المصدر والصوت والصورة والترجمة والحقوق، ثم اعتمده من الطابور.
              الاعتماد ليس نشرًا: النشر يتم من{" "}
              <Link href="/admin/video/control-centre" className="font-semibold text-brand-gold underline decoration-brand-gold/40 underline-offset-4">
                مركز التحكم بالنشر
              </Link>
              ، والطابور لا ينشر شيئًا من تلقاء نفسه.
            </p>
          </div>
          <Link href="/admin/video/requests?filter=review" className="rounded-xl bg-brand-gold px-5 py-2.5 text-sm font-bold text-black hover:opacity-90">راجع الطابور</Link>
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
              <span className="shrink-0 rounded-lg border border-brand-gold/10 px-2 py-0.5 text-[11px] text-brand-cream/40">{module.detail}</span>
            </div>
            <p className="mt-2 text-sm leading-7 text-brand-cream/50">{module.description}</p>
          </Link>
        ))}
      </section>

      <p className="text-xs text-brand-cream/25">آخر تحديث للبيانات: {formatAdminDateTime(snapshot.generatedAt)}</p>
    </Container>
  );
}
