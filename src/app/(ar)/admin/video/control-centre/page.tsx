// resource-gate: cost requests=4 bytes=32000
//
// Four reads at most per view: the switches, their history, the slots (which carry their own queue rows and
// skips through the foreign keys) and the recent queue for the counts and the p90. Each panel reports its own
// failure rather than taking the page down with it - a page that answers "I could not read the slots" is more
// useful than one that answers nothing.

import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { loadControlCentre, switchLabelAr, type Section } from "@/features/admin/video-control/control-centre";
import {
  purgeLeaseLineAr,
  purgeLeaseStateAr,
  type PurgeLease,
} from "@/features/videos/services/video-purge-lease";
import { WriteControls } from "@/features/admin/video-control/write-controls";

export const dynamic = "force-dynamic";

/**
 * The control centre: what is scheduled, what is ready, why nothing is, and what the switches are set to.
 *
 * Every panel says where its number came from. A count with no table named beside it is a number nobody can
 * check, and this page exists because facts about one slot lived in six places.
 */

const SLOT_STYLE: Record<string, string> = {
  READY: "border-emerald-400/25 bg-emerald-400/5 text-emerald-200",
  GENERATING: "border-amber-400/25 bg-amber-400/5 text-amber-200",
  MISSING: "border-red-400/25 bg-red-400/5 text-red-200",
};

// No title inside the panel: it sits under its own heading, and a panel that repeated the heading said the
// section's name twice and its state not at all. The failure case names its state instead.
function Unavailable({ section }: { section: Extract<Section<unknown>, { state: "empty" | "unreadable" }> }) {
  const empty = section.state === "empty";
  return (
    <div className={`rounded-2xl border p-5 ${empty ? "border-brand-gold/15 bg-black/15" : "border-red-400/25 bg-red-400/5"}`}>
      {empty ? null : <p className="text-sm font-bold text-red-200">تعذّرت القراءة</p>}
      <p className={`${empty ? "" : "mt-2 "}text-sm leading-7 text-brand-cream/60`}>
        {empty ? (section as { noteAr: string }).noteAr : (section as { reasonAr: string }).reasonAr}
      </p>
      {!empty ? <p className="mt-2 text-[11px] text-red-200/70">هذه الحالة غير معروفة، وليست صفرًا.</p> : null}
    </div>
  );
}

// The purge lock, and how old it is. A pipeline that has produced nothing for seventeen hours should say why
// on the page, not leave a person to infer it from a refusal on a switch. Nothing is printed when the lock is
// clear: a line that always says "no lock" is a line people stop reading.
function PurgeLeaseNote({ section }: { section: Section<PurgeLease> }) {
  if (section.state !== "ok") {
    // "empty" cannot happen for this section (an absent lock row reads as clear), but the type allows it, and a
    // note that rendered nothing in that case would be a page silently dropping a state it was handed.
    const unreadable = section.state === "unreadable";
    return (
      <div className={`rounded-2xl border p-5 ${unreadable ? "border-red-400/25 bg-red-400/5" : "border-brand-gold/15 bg-black/15"}`}>
        <p className="text-xs text-ink-faint">قفل التنظيف</p>
        <p className="mt-2 text-sm leading-7 text-brand-cream/60">{unreadable ? section.reasonAr : section.noteAr}</p>
        {unreadable ? <p className="mt-2 text-[11px] text-red-200/70">هذه الحالة غير معروفة، وتُعامل كقفل حتى تُقرأ.</p> : null}
      </div>
    );
  }
  const lease = section.value;
  const line = purgeLeaseLineAr(lease);
  if (!line) return null;
  const tone =
    lease.state === "active"
      ? "border-amber-400/25 bg-amber-400/5"
      : lease.state === "expired"
        ? "border-brand-gold/15 bg-black/15"
        : "border-red-400/25 bg-red-400/5";
  return (
    <div className={`rounded-2xl border p-5 ${tone}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs text-ink-faint">قفل التنظيف</p>
        <span className="rounded-full border border-current/30 px-2.5 py-1 text-xs">{purgeLeaseStateAr(lease)}</span>
      </div>
      <p className="mt-2 text-sm leading-7 text-brand-cream/80">{line}</p>
    </div>
  );
}

// The label comes from the module so it can be asserted: a switch that renders "off" while it is on is the
// most dangerous thing this screen could show.

export const metadata: Metadata = { title: "مواعيد النشر | الأدمن" };

export default async function AdminVideoControlCentrePage() {
  // Read, not manage: this page reports state and hosts the switches, and the switches carry their own
  // manage check through the server actions behind them. A viewer who may look at the pipeline must not
  // need the permission that changes it.
  await requireAdminPermission("video.read");
  const snapshot = await loadControlCentre();
  // One list for the page: the slots as the schedule actually runs them, and whether there is any at all.
  const slotList = snapshot.slots.state === "ok" ? snapshot.slots.value : [];

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-2">
        <Link href="/admin/video" className="text-xs text-brand-gold/60 hover:text-brand-gold">
          ← العودة إلى مصنع الفيديو
        </Link>
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">PUBLISH CONTROL</p>
        <h1 className="text-3xl font-bold text-brand-gold">مركز التحكم بالنشر</h1>
        <p className="max-w-3xl text-sm leading-7 text-brand-cream/55">
          حال كل وقت نشر، وسبب الحال، والمهلة المشتقة التي يبدأ عندها التوليد، والمفاتيح كما هي في قاعدة
          البيانات مع آخر تغيير لها.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">جدول أوقات النشر</h2>
        {snapshot.slots.state === "ok" ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {slotList.map((slot) => (
              <article key={slot.id} className={`rounded-2xl border p-5 ${SLOT_STYLE[slot.state.state] ?? "border-brand-gold/15"}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-2xl font-bold" dir="ltr">
                    {slot.timeLabel}
                  </p>
                  <span className="rounded-full border border-current/30 px-2.5 py-1 text-xs">{slot.state.labelAr}</span>
                </div>
                {/* The day the slot next runs comes first: «06:30» on its own does not say whether that is
                    tonight or tomorrow, and on a schedule that is half of what the time means. */}
                <p className="mt-2 text-xs text-brand-cream/60">{slot.dayLineAr} · {slot.platforms.join(" · ")}</p>
                <p className="mt-1 text-xs text-brand-cream/60">يبدأ التوليد {slot.generationStartLabel}</p>
                {!slot.enabled ? <p className="mt-2 text-xs text-ink-faint">هذا الوقت متوقف.</p> : null}
                {slot.state.reasonAr ? <p className="mt-2 text-sm leading-7">{slot.state.reasonAr}</p> : null}
                {slot.skip ? (
                  <p className="mt-2 text-xs text-brand-cream/50">
                    آخر تخطٍّ: {slot.skip.branch} — {slot.skip.reasonAr}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <Unavailable section={snapshot.slots} />
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">المهلة المشتقة</h2>
        {snapshot.lead.state === "ok" ? (
          slotList.length ? (
          <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
            <p className="text-sm text-brand-cream/80">
              {snapshot.lead.value.minutes} دقيقة قبل وقت النشر، محسوبة من ثلاثة حدود لا من رقم محفوظ:
            </p>
            <ul className="mt-3 space-y-2 text-xs text-brand-cream/60">
              {snapshot.lead.value.terms.map((term) => (
                // The equation is isolated as left-to-right: inside an RTL paragraph "3.5 × 60 = 210" lays
                // out as "210 = 60 × 3.5" and reads as nonsense, which is the kind of plausible-and-wrong a
                // screen full of numbers has to avoid.
                <li key={term.key} className="flex flex-wrap items-baseline gap-x-2">
                  <span>{term.labelAr}:</span>
                  <bdi dir="ltr" className="text-brand-cream/80">{snapshot.lead.state === "ok" ? snapshot.lead.value.equationsAr[term.key] : ""}</bdi>
                  <span className="text-[11px] text-ink-faint">
                    {term.key === "renders" && snapshot.lead.state === "ok" ? snapshot.lead.value.measuredAr : term.source}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-brand-cream/45">{snapshot.lead.value.measuredAr}</p>
            <p className="mt-3 text-xs text-brand-gold/70">{snapshot.lead.value.nextSlotAr}</p>
            {snapshot.lead.value.skipReasonAr ? (
              // The branch that stopped says why, in the owner's own words, on the same card as the
              // counts. A reason that lives only in video_branch_skips is a reason nobody reads.
              <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] leading-5 text-amber-200">
                {snapshot.lead.value.skipReasonAr}
              </p>
            ) : null}
            {snapshot.lead.value.overnight ? (
              <p className="mt-1 text-xs text-amber-200/80">المهلة تتجاوز ست ساعات، فالتوليد يبدأ الليلة السابقة.</p>
            ) : null}
          </div>
          ) : (
            // With no saved time there is nothing to derive a deadline for. Printing the three-limit
            // arithmetic anyway reads as a result with a disclaimer under it, so the empty state prints the
            // rule and no numbers, and the numbers appear only when a time exists to compute them for.
            <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
              <p className="text-sm text-brand-cream/80">
                المهلة ليست رقمًا محفوظًا. تُحسب من ثلاثة حدود قبل وقت النشر:
              </p>
              <ul className="mt-3 space-y-2 text-xs text-brand-cream/60">
                <li>توليد الصفوف: عدد الفيديوهات في الدفعة × زمن التوليد المقيس من الطابور.</li>
                <li>إصلاح تلقائي واحد: انتظار الإصلاح + إعادة توليد واحدة.</li>
                <li>هامش القرار: وقت بعد آخر توليد لقرار النشر.</li>
              </ul>
              <p className="mt-3 text-[11px] text-ink-faint">
                الحدود الثلاثة من <bdi dir="ltr">admin_settings</bdi>: عدد الدفعة، وانتظار الإصلاح، وهامش القرار. وزمن
                التوليد من <bdi dir="ltr">render_duration_ms</bdi> في الطابور، لا من رقم مذكور هنا.
              </p>
              <p className="mt-3 text-xs text-brand-gold/70">
                لا وقت نشر محفوظ الآن، فلا شيء تُحسب له هذه المهلة. تظهر الأرقام في هذا المكان عندما يوجد وقت.
              </p>
            </div>
          )
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">المفاتيح</h2>
        {/* Above the switches, because it is the reason one of them may refuse. */}
        <PurgeLeaseNote section={snapshot.purgeLease} />
        {snapshot.switches.state === "ok" ? (
          <div className="grid gap-3 md:grid-cols-2">
            {snapshot.switches.value.map((item) => (
              <div key={item.key} className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
                <p className="text-xs text-ink-faint">{item.labelAr}</p>
                <p
                  className={`mt-2 inline-block rounded-xl border px-3 py-1 text-2xl font-bold ${
                    item.value === true
                      ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
                      : item.value === false
                        ? "border-red-400/40 bg-red-400/10 text-red-200"
                        : "border-brand-gold/25 bg-black/20 text-brand-cream/80"
                  }`}
                >
                  {switchLabelAr(item.value)}
                </p>
                <p className="mt-2 text-[11px] text-brand-cream/50">
                  آخر تغيير:{" "}
                  {item.lastChangeAtAr ? (
                    <>
                      <bdi>{item.lastChangeAtAr}</bdi>
                      {` — ${item.lastChangeOperationAr} — ${item.lastChangeActorAr}`}
                    </>
                  ) : (
                    "لا يوجد تغيير مسجّل"
                  )}
                </p>
                <p className="mt-1 text-[11px] text-ink-faint" dir="ltr">
                  {item.sourceAr}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <Unavailable section={snapshot.switches} />
        )}
        <p className="text-[11px] leading-6 text-brand-cream/45">{snapshot.schedulerNoteAr}</p>
      </section>

      {snapshot.switches.state === "ok" ? (
        <WriteControls
          switches={snapshot.switches.value
            .filter((item) => item.key === "video_automation_enabled" || item.key === "video_automation_auto_publish")
            .map((item) => ({ key: item.key, labelAr: item.labelAr, value: item.value === true ? true : item.value === false ? false : null }))}
          slots={
            snapshot.slots.state === "ok"
              ? {
                  state: "ok",
                  slots: snapshot.slots.value.map((slot) => ({
                    id: slot.id,
                    timeLabel: slot.timeLabel,
                    minuteOfDay: slot.minuteOfDay,
                    daysLabel: slot.daysLabel,
                    dayLabelAr: slot.dayLabelAr,
                    dayLineAr: slot.dayLineAr,
                    platforms: slot.platforms,
                    enabled: slot.enabled,
                  })),
                }
              : { state: "not_applied", noteAr: snapshot.slots.state === "empty" ? snapshot.slots.noteAr : snapshot.slots.reasonAr }
          }
        />
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">أرقام، كل واحد من طاولته</h2>
        {snapshot.counts.state === "ok" ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {snapshot.counts.value.map((count) => (
              <div key={count.labelAr} className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
                <p className="text-xs text-ink-faint">{count.labelAr}</p>
                <p className="mt-1 text-2xl font-bold text-brand-cream/85">{count.value}</p>
                <p className="mt-1 text-[11px] text-ink-faint" dir="ltr">
                  {count.sourceAr}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <Unavailable section={snapshot.counts} />
        )}
      </section>
    </Container>
  );
}
