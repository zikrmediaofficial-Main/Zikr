import { LocaleLink as Link } from "@/components/layout/locale-link";
import { loadControlCentre, switchLabelAr, type ControlCentre, type Section } from "@/features/admin/video-control/control-centre";
import { AdminCard } from "@/features/admin/components/ui/admin-card";

/**
 * لوحة اليوم: أول شاشة في اللوحة، وهي جواب سؤال واحد.
 *
 * السؤال الذي يُفتح من أجله الإدمين كل يوم: «هل نُشر شيء، وإن لم يُنشر فلماذا، وما
 * الذي ينتظرني الآن». كان الجواب يُجمّع من أربع صفحات — مركز التحكم، الطوابير، طلبات
 * الفيديو، التنبيهات — وكل واحدة منها تعرض جزءًا. هذه الشاشة تجمع الأربعة في قراءة
 * واحدة من نفس الطاولات، ولا تضيف طاولة ولا صلاحية.
 *
 * قاعدتان تمنعانها من أن تصير لوحة أرقام أخرى:
 * - كل رقم يظهر بجانب اسم طاولته، كما يفعله مركز التحكم أصلًا.
 * - ما لم يُقرأ يُقال إنه لم يُقرأ، ولا يُعرض صفرًا. صفر كاذب أسوأ من فراغ.
 */

// The table stores platform keys; the panel reads Arabic. Printing the raw keys put
// "site · youtube · facebook" in the middle of an Arabic screen, which is the panel showing its
// own schema to the person it is meant to inform.
const PLATFORM_AR: Record<string, string> = {
  site: "الموقع",
  youtube: "يوتيوب",
  facebook: "فيسبوك",
  instagram: "إنستغرام",
  tiktok: "تيك توك",
  x: "إكس",
};

function platformsAr(platforms: readonly string[]): string {
  return platforms.map((platform) => PLATFORM_AR[platform] ?? platform).join(" · ");
}

function SectionNote({ section }: { section: Extract<Section<unknown>, { state: "empty" | "unreadable" }> }) {
  const unreadable = section.state === "unreadable";
  return (
    <p className={`mt-2 text-[11px] leading-6 ${unreadable ? "text-red-300" : "text-brand-cream/45"}`}>
      {unreadable ? "تعذّرت القراءة: " : ""}
      {unreadable ? section.reasonAr : section.noteAr}
    </p>
  );
}

/**
 * The view is separate from the read so it can be rendered without a database: a screen that
 * can only be looked at behind a live session is a screen nobody reviews before it ships.
 */
export function AdminTodayView({ snapshot }: { snapshot: ControlCentre }) {
  const switches = snapshot.switches.state === "ok" ? snapshot.switches.value : [];
  const automation = switches.find((item) => item.key === "video_automation_enabled");
  const autoPublish = switches.find((item) => item.key === "video_automation_auto_publish");
  const slots = snapshot.slots.state === "ok" ? [...snapshot.slots.value].sort((a, b) => a.dayOffset - b.dayOffset) : [];
  const next = slots[0];
  const counts = snapshot.counts.state === "ok" ? snapshot.counts.value : [];

  // «يعمل» لا تُستنتج من غياب خطأ: تُقرأ من مفتاح التشغيل نفسه. ومفتاح لم يُقرأ ليس
  // مفتوحًا ولا مقفولًا، بل مجهول، ويُقال كذلك.
  const running = automation?.value === true ? "running" : automation?.value === false ? "stopped" : "unknown";
  const banner =
    running === "running"
      ? { tone: "border-emerald-500/25 bg-emerald-500/8", title: "النشر يعمل", ink: "text-emerald-300", body: "التشغيل الآلي مفتوح. الأوقات القادمة ستُنشر في وقتها." }
      : running === "stopped"
        ? { tone: "border-red-500/30 bg-red-500/10", title: "النشر مقفول", ink: "text-red-300", body: "التشغيل الآلي مقفول. لن يُنتج ولن يُنشر شيء حتى يُفتح من مركز التحكم." }
        : { tone: "border-amber-500/25 bg-amber-500/8", title: "حالة النشر غير معروفة", ink: "text-amber-300", body: "لم يُقرأ مفتاح التشغيل الآلي. هذه حالة مجهولة، وليست «مقفولًا»." };

  return (
    <section className="space-y-4" dir="rtl" aria-labelledby="admin-today-heading">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.18em] text-ink-faint">اليوم</p>
          <h1 id="admin-today-heading" className="mt-1 text-3xl font-bold text-brand-gold">لوحة اليوم</h1>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-brand-cream/55">
            هل نُشر شيء، وإن لم يُنشر فلماذا، وما الذي ينتظر قرارك. كل رقم بجانبه طاولته، وما لم يُقرأ يُقال إنه لم يُقرأ.
          </p>
        </div>
        <Link href="/admin/video/control-centre" className="rounded-xl border border-brand-gold/25 px-4 py-2 text-sm text-brand-gold transition hover:bg-brand-gold/10">
          مركز التحكم بالنشر
        </Link>
      </header>

      <div className={`rounded-2xl border p-5 ${banner.tone}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className={`text-lg font-bold ${banner.ink}`}>{banner.title}</p>
            <p className="mt-1 text-xs leading-6 text-brand-cream/60">{banner.body}</p>
          </div>
          {next ? (
            <div className="text-left">
              <p className="text-[11px] text-brand-cream/45">الوقت القادم</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-brand-cream" dir="ltr">{next.timeLabel}</p>
              <p className="mt-1 text-[11px] text-brand-cream/50">{next.dayLineAr} · {next.state.labelAr}</p>
            </div>
          ) : null}
        </div>
        {snapshot.switches.state !== "ok" ? <SectionNote section={snapshot.switches} /> : null}
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <AdminCard padded={false} className="p-4">
          <p className="text-[11px] text-brand-cream/45">التشغيل الآلي</p>
          <p className="mt-2 text-xl font-bold text-brand-cream">{switchLabelAr(automation?.value ?? null)}</p>
          <p className="mt-1 text-[11px] leading-5 text-brand-cream/40">{automation?.lastChangeAtAr || "لا يوجد تغيير مسجّل"} · {automation?.sourceAr ?? "admin_settings"}</p>
        </AdminCard>
        <AdminCard padded={false} className="p-4">
          <p className="text-[11px] text-brand-cream/45">النشر التلقائي</p>
          <p className="mt-2 text-xl font-bold text-brand-cream">{switchLabelAr(autoPublish?.value ?? null)}</p>
          <p className="mt-1 text-[11px] leading-5 text-brand-cream/40">{autoPublish?.lastChangeAtAr || "لا يوجد تغيير مسجّل"} · {autoPublish?.sourceAr ?? "admin_settings"}</p>
        </AdminCard>
        {counts.slice(0, 2).map((count) => (
          <AdminCard key={count.labelAr} className="p-4">
            <p className="text-[11px] text-brand-cream/45">{count.labelAr}</p>
            <p className="mt-2 text-xl font-bold tabular-nums text-brand-cream">{count.value.toLocaleString("ar-EG-u-nu-latn")}</p>
            <p className="mt-1 text-[11px] leading-5 text-brand-cream/40">{count.sourceAr}</p>
          </AdminCard>
        ))}
        {!counts.length ? (
          <AdminCard padded={false} className="p-4">
            <p className="text-[11px] text-brand-cream/45">الطوابير</p>
            <p className="mt-2 text-sm text-brand-cream/55">لم تُقرأ أعداد الطوابير.</p>
          </AdminCard>
        ) : null}
      </div>

      <AdminCard padded={false} className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-brand-gold/10 px-4 py-3">
          <p className="text-sm font-bold text-brand-cream">أوقات النشر كما هي في الطاولة</p>
          <Link href="/admin/video/control-centre" className="text-[11px] text-brand-gold hover:underline">التفاصيل والمفاتيح ←</Link>
        </div>
        {snapshot.slots.state === "ok" ? (
          <ul className="divide-y divide-brand-gold/8">
            {slots.slice(0, 4).map((slot) => (
              <li key={slot.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="flex items-center gap-3">
                  <span className="text-lg font-bold tabular-nums text-brand-cream" dir="ltr">{slot.timeLabel}</span>
                  <span className="text-[11px] text-brand-cream/45">{slot.dayLineAr}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-[11px] text-brand-cream/45">{platformsAr(slot.platforms)}</span>
                  <span className="rounded-full border border-brand-gold/15 px-2.5 py-0.5 text-[11px] text-brand-cream/65">{slot.state.labelAr}</span>
                  {!slot.enabled ? <span className="text-[11px] text-ink-faint">هذا الوقت متوقف</span> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="px-4 py-3"><SectionNote section={snapshot.slots} /></div>
        )}
        <p className="border-t border-brand-gold/10 px-4 py-2 text-[10px] leading-5 text-brand-cream/30">{snapshot.schedulerNoteAr}</p>
      </AdminCard>
    </section>
  );
}

export async function AdminTodayPanel() {
  const snapshot = await loadControlCentre();
  return <AdminTodayView snapshot={snapshot} />;
}
