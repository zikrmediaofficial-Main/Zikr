"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import type { ProgrammeDay, ReadResult, TemplateOption, TypeFilmRow, TypePanelRow } from "./load-type-panel";
import {
  BACKGROUND_FAMILIES,
  BACKGROUND_FAMILY_LABELS_AR,
  CONTROL_WIRING,
  PLAN_KIND_LABELS_AR,
  TYPE_PLAN_KINDS,
  WIRING_LABELS_AR,
  generationStartFor,
  weekdaysLabelAr,
  type BackgroundFamily,
  type TypePlanKind,
  type TypePublishTime,
} from "./type-settings";

/**
 * The rows: one per type, opened in place.
 *
 * Every field carries its state — read by the factory now, or stored for the step that will read it — because
 * the one thing this screen must never do is let a saved value look like a working one. The plan is the
 * control that is live today, so it comes first in the row; the look and the times follow with their labels.
 */

type Props = {
  programmeDay: ProgrammeDay | null;
  canManage: boolean;
  rows: TypePanelRow[];
  publishTimes: ReadResult<Record<string, TypePublishTime[]>>;
  templates: ReadResult<TemplateOption[]>;
  recentFilms: ReadResult<Record<string, TypeFilmRow[]>>;
};

type Outcome = { kind: "idle" } | { kind: "busy" } | { kind: "ok"; text: string } | { kind: "error"; text: string };

const NUMBER_AR = new Intl.NumberFormat("ar-EG");

function WiringNote({ control }: { control: keyof typeof CONTROL_WIRING }) {
  const wiring = CONTROL_WIRING[control];
  return (
    <span
      className={`ms-2 rounded-full border px-2 py-0.5 text-[10px] ${
        wiring === "wired"
          ? "border-emerald-400/30 bg-emerald-400/5 text-emerald-200"
          : "border-brand-gold/20 bg-black/20 text-brand-cream/45"
      }`}
    >
      {WIRING_LABELS_AR[wiring]}
    </span>
  );
}

export default function TypeRowsClient({ programmeDay, canManage, rows, publishTimes, templates, recentFilms }: Props) {
  const router = useRouter();
  const [openSlug, setOpenSlug] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {templates.state === "failed" ? (
        <p className="rounded-2xl border border-red-400/25 bg-red-400/5 p-4 text-sm leading-7 text-red-200">
          تعذّرت قراءة القوالب، فلن تُعرض قائمة القوالب. بقية الخانات تعمل.
        </p>
      ) : null}
      {rows.map((row) => (
        <TypeRow
          key={row.type_slug}
          row={row}
          programmeDay={programmeDay}
          canManage={canManage}
          open={openSlug === row.type_slug}
          onToggle={() => setOpenSlug((current) => (current === row.type_slug ? null : row.type_slug))}
          templates={templates.state === "ok" ? templates.value : []}
          templatesUnreadable={templates.state === "failed"}
          films={recentFilms.state === "ok" ? (recentFilms.value[row.type_slug] ?? []) : { failed: recentFilms.reasonAr }}
          times={
            publishTimes.state === "ok"
              ? (publishTimes.value[row.type_slug] ?? [])
              : { failed: publishTimes.reasonAr }
          }
          onSaved={() => router.refresh()}
        />
      ))}
    </div>
  );
}

function TypeRow({
  row,
  programmeDay,
  canManage,
  open,
  onToggle,
  templates,
  templatesUnreadable,
  times,
  films,
  onSaved,
}: {
  row: TypePanelRow;
  programmeDay: ProgrammeDay | null;
  canManage: boolean;
  open: boolean;
  onToggle: () => void;
  templates: TemplateOption[];
  templatesUnreadable: boolean;
  times: TypePublishTime[] | { failed: string };
  films: TypeFilmRow[] | { failed: string };
  onSaved: () => void;
}) {
  const initialTimes = useMemo(() => (Array.isArray(times) ? times : []), [times]);
  const [planKind, setPlanKind] = useState<TypePlanKind>(row.plan_kind as TypePlanKind);
  const [planRef, setPlanRef] = useState(row.plan_ref ?? "");
  const [templateSlug, setTemplateSlug] = useState(row.template_slug ?? "");
  const [backgroundFamily, setBackgroundFamily] = useState(row.background_family ?? "");
  const [lead, setLead] = useState(String(row.generation_lead_minutes));
  const [dailyTarget, setDailyTarget] = useState(row.daily_target === null ? "" : String(row.daily_target));
  const [active, setActive] = useState(row.active);
  const [slotTimes, setSlotTimes] = useState<TypePublishTime[]>(initialTimes);
  const [newTime, setNewTime] = useState("06:30");
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" });

  const counts = [
    { label: "سلاسل", value: row.series_count },
    { label: "سيناريوهات", value: row.scenario_count },
    { label: "حلقات", value: row.episode_count },
    { label: "جاهزة", value: row.ready_count },
    { label: "أفلام من الحلقات", value: row.films_from_series },
    { label: "منشورة", value: row.episodes_published },
  ];

  async function save() {
    setOutcome({ kind: "busy" });
    const payload: Record<string, unknown> = {
      active,
      planKind,
      planRef: planRef.trim() === "" ? null : planRef.trim(),
      templateSlug: templateSlug.trim() === "" ? null : templateSlug.trim(),
      backgroundFamily: backgroundFamily === "" ? null : backgroundFamily,
      generationLeadMinutes: Number(lead),
      dailyTarget: dailyTarget.trim() === "" ? null : Number(dailyTarget),
    };
    if (Array.isArray(times)) payload.publishTimes = slotTimes;
    try {
      const response = await fetch(`/api/admin/video/types/${encodeURIComponent(row.type_slug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setOutcome({ kind: "error", text: body?.error ?? "لم يُحفظ." });
        return;
      }
      setOutcome({ kind: "ok", text: "حُفظ. الخانات المعلّمة «محفوظ» لم يقرأها المصنع بعد." });
      onSaved();
    } catch (error) {
      setOutcome({ kind: "error", text: error instanceof Error ? error.message : String(error) });
    }
  }

  // A type with times that is not in today's four can come in for one of them, today only. The owner picks
  // which type gives way; nothing here picks for him, and the count stays four.
  const inToday = programmeDay ? programmeDay.slots.some((slot) => slot.typeSlug === row.type_slug) : true;
  const hasTimes = Array.isArray(times) && times.length > 0;
  const canSwapIn = canManage && programmeDay !== null && hasTimes && !inToday;

  async function swapIn(outSlug: string) {
    setOutcome({ kind: "busy" });
    try {
      const response = await fetch("/api/admin/video/programme-day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outSlug, inSlug: row.type_slug }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setOutcome({ kind: "error", text: body?.error ?? "لم يتم التبديل." });
        return;
      }
      setOutcome({ kind: "ok", text: "دخل برنامج اليوم بدل النوع اللي اخترته. التبديل لليوم ده فقط." });
      onSaved();
    } catch (error) {
      setOutcome({ kind: "error", text: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <article className="surface-light rounded-2xl border border-brand-gold/15 bg-black/15">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-right"
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-base font-bold text-brand-cream">{row.name_ar}</span>
          <bdi dir="ltr" className="text-[11px] text-ink-faint">
            {row.type_slug}
          </bdi>
          <span className="rounded-full border border-brand-gold/20 px-2 py-0.5 text-[10px] text-brand-cream/50">
            {row.source_kind === "generated" ? "يُولَّد" : row.source_kind === "assembled" ? "يُقتطع" : "يدوي"}
          </span>
          {!row.active ? (
            <span className="rounded-full border border-amber-400/30 bg-amber-400/5 px-2 py-0.5 text-[10px] text-amber-200">
              متوقف
            </span>
          ) : null}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-brand-cream/55">
          {counts.map((count) => (
            <span key={count.label}>
              {count.label}: {NUMBER_AR.format(count.value)}
            </span>
          ))}
          <span className="text-brand-gold/70">{open ? "إغلاق" : "فتح"}</span>
        </span>
      </button>

      {open ? (
        <div className="space-y-5 border-t border-brand-gold/10 px-5 py-5">
          {!canManage ? (
            <p className="rounded-xl border border-brand-gold/15 bg-black/20 p-4 text-sm leading-7 text-brand-cream/60">
              هذا الصف للقراءة فقط: تعديله يحتاج صلاحية إدارة الفيديو.
            </p>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="block text-brand-cream/70">
                الخطة <WiringNote control="plan" />
              </span>
              <select
                value={planKind}
                disabled={!canManage}
                onChange={(event) => setPlanKind(event.target.value as TypePlanKind)}
                className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-brand-cream"
              >
                {TYPE_PLAN_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {PLAN_KIND_LABELS_AR[kind]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-sm">
              <span className="block text-brand-cream/70">
                مرجع الخطة{" "}
                <span className="text-[10px] text-ink-faint">
                  {planKind === "khatmah"
                    ? "اسم خطة الختمة، مثل mushaf-khatmah"
                    : planKind === "series"
                      ? "slug السلسلة"
                      : "يُترك فارغًا"}
                </span>
              </span>
              <input
                value={planRef}
                disabled={!canManage || planKind === "library" || planKind === "manual"}
                onChange={(event) => setPlanRef(event.target.value)}
                dir="ltr"
                className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-brand-cream disabled:opacity-40"
              />
            </label>

            <label className="space-y-1 text-sm">
              <span className="block text-brand-cream/70">
                القالب <WiringNote control="template" />
              </span>
              <select
                value={templateSlug}
                disabled={!canManage || templatesUnreadable}
                onChange={(event) => setTemplateSlug(event.target.value)}
                className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-brand-cream disabled:opacity-40"
              >
                <option value="">حسب المصنع</option>
                {templates.map((template) => (
                  <option
                    key={template.slug}
                    value={template.slug}
                    disabled={!template.pinnable && template.slug !== templateSlug}
                  >
                    {template.title ?? template.slug}
                    {template.pinnable ? "" : ` — لا يصلح للتثبيت: ${template.pinnableReasonAr ?? "مستبعدة"}`}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-sm">
              <span className="block text-brand-cream/70">
                الخلفية <WiringNote control="background" />
              </span>
              <select
                value={backgroundFamily}
                disabled={!canManage}
                onChange={(event) => setBackgroundFamily(event.target.value)}
                className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-brand-cream disabled:opacity-40"
              >
                <option value="">حسب المصنع</option>
                {BACKGROUND_FAMILIES.map((family) => (
                  <option key={family} value={family}>
                    {BACKGROUND_FAMILY_LABELS_AR[family as BackgroundFamily]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-sm">
              <span className="block text-brand-cream/70">
                مهلة التوليد قبل النشر (دقائق) <WiringNote control="generationLead" />
              </span>
              <span className="block text-[11px] leading-6 text-brand-cream/45">
                المصنع يبدأ التوليد قبل وقت النشر بالمهلة الأكبر بين رقمك ده والمهلة اللي بيحسبها من قياسات
                الطابور، لا الأصغر: رقمك يقدر يبدأ التوليد بدري، ومش يقدر يأخّره عن الوقت اللي محتاجه الفيلم.
              </span>
              <input
                type="number"
                min={0}
                max={1440}
                value={lead}
                disabled={!canManage}
                onChange={(event) => setLead(event.target.value)}
                dir="ltr"
                className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-brand-cream disabled:opacity-40"
              />
            </label>

            <label className="space-y-1 text-sm">
              <span className="block text-brand-cream/70">
                الهدف اليومي <WiringNote control="dailyTarget" />
              </span>
              <span className="block text-[11px] leading-6 text-brand-cream/45">
                عدد أفلام هذا النوع في اليوم. تركه فارغًا يعني أن النوع يخضع للسقف العام وحده، وهو ما كان يحدث
                قبل هذه الخانة. الرقم هنا يقصّ هذا النوع وحده ولا يرفع السقف العام.
              </span>
              <input
                type="number"
                min={0}
                max={100}
                value={dailyTarget}
                placeholder="فراغ = الهدف العام"
                disabled={!canManage}
                onChange={(event) => setDailyTarget(event.target.value)}
                dir="ltr"
                className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-brand-cream disabled:opacity-40"
              />
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-sm text-brand-cream/70">
              أوقات النشر <WiringNote control="publishTimes" />
            </p>
            <p className="text-[11px] leading-6 text-brand-cream/45">
              النوع اللي له أوقات بيخرج فيلمه في أقرب وقت منها. النوع اللي مالوش أوقات بيفضل على برنامج
              المصنع: أربعة أفلام في اليوم — القرآن ٠٨:٠٠، الحديث ٠٦:٣٠، الدعاء ٢٠:٠٠، الأذكار ١٨:٠٠ — ومفيش
              نوع تاني بيخرج في البرنامج دلوقتي. النوع اللي مش من الأربعة دول محتاج تدخّله بدل واحد منهم،
              وهياخد وقته بدل وقت اللي خرج.
            </p>
            {times && !Array.isArray(times) ? (
              <p className="text-sm leading-7 text-red-200">تعذّرت قراءة الأوقات: {times.failed}</p>
            ) : slotTimes.length === 0 ? (
              <p className="text-sm leading-7 text-brand-cream/55">
                لا وقت نشر محفوظ لهذا النوع. أضف وقتًا ليصبح له موعد.
              </p>
            ) : (
              <ul className="space-y-2">
                {slotTimes.map((slot, index) => (
                  <li
                    key={`${slot.time}-${index}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-gold/10 bg-black/20 px-3 py-2 text-sm"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <bdi dir="ltr" className="text-lg font-bold text-brand-cream/85">
                        {slot.time}
                      </bdi>
                      <span className="text-[11px] text-brand-cream/50">{weekdaysLabelAr(slot.weekdays)}</span>
                      {slot.platforms.length ? (
                        <bdi dir="ltr" className="text-[11px] text-ink-faint">
                          {slot.platforms.join(" · ")}
                        </bdi>
                      ) : null}
                      <span className="text-[11px] text-brand-gold/70">
                        يبدأ التوليد {generationStartFor(slot.time, Number(lead) || 0) ?? "—"} على الأكثر
                      </span>
                    </span>
                    {canManage ? (
                      <button
                        type="button"
                        onClick={() => setSlotTimes((current) => current.filter((_, position) => position !== index))}
                        className="rounded-lg border border-red-400/25 px-2 py-1 text-[11px] text-red-200"
                      >
                        حذف
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {canManage && Array.isArray(times) ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="time"
                  value={newTime}
                  onChange={(event) => setNewTime(event.target.value)}
                  dir="ltr"
                  className="rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-brand-cream"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSlotTimes((current) =>
                      current.some((slot) => slot.time === newTime)
                        ? current
                        : [...current, { time: newTime, weekdays: [0, 1, 2, 3, 4, 5, 6], platforms: [] }].sort((a, b) =>
                            a.time.localeCompare(b.time),
                          ),
                    )
                  }
                  className="rounded-xl border border-brand-gold/25 px-3 py-2 text-sm text-brand-gold"
                >
                  أضف وقتًا
                </button>
                <span className="text-[11px] text-ink-faint">
                  يُضاف لكل أيام الأسبوع؛ احذفه وأضفه مرة أخرى ليوم واحد لاحقًا.
                </span>
              </div>
            ) : null}
          </div>

          <div className="space-y-2 rounded-xl border border-brand-gold/10 bg-black/15 p-3">
            <p className="text-sm text-brand-cream/70">
              آخر ما طُلب لهذا النوع، وحالته
            </p>
            {!Array.isArray(films) ? (
              <p className="text-sm leading-7 text-red-200">تعذّرت قراءة أفلام النوع: {films.failed}</p>
            ) : films.length === 0 ? (
              <p className="text-sm leading-7 text-brand-cream/55">لا فيلم مسجّل لهذا النوع بعد.</p>
            ) : (
              <ul className="space-y-1">
                {films.map((film) => {
                  const state =
                    film.status === "published"
                      ? { label: "منشور", tone: "text-emerald-200 border-emerald-400/30" }
                      : film.status === "completed"
                        ? { label: "مولّد، لم يُنشر", tone: "text-brand-gold border-brand-gold/30" }
                        : film.status === "queued" || film.status === "processing"
                          ? { label: "في الطابور", tone: "text-brand-cream/60 border-brand-cream/20" }
                          : film.status === "failed" || film.status === "cancelled"
                            ? { label: "فشل", tone: "text-red-200 border-red-400/30" }
                            : { label: film.status, tone: "text-brand-cream/60 border-brand-cream/20" };
                  return (
                    <li key={film.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] ${state.tone}`}>{state.label}</span>
                      <bdi dir="ltr" className="text-[11px] text-ink-faint">
                        {film.label ?? film.id.slice(0, 8)}
                      </bdi>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {canSwapIn && programmeDay ? (
            <div className="space-y-2 rounded-xl border border-brand-gold/20 bg-brand-gold/5 p-3">
              <p className="text-sm leading-7 text-brand-cream/75">
                النوع ده مش في برنامج اليوم، وله أوقات. تدخّله بدل نوع من الأربعة؟ البرنامج يفضل أربعة.
              </p>
              <div className="flex flex-wrap gap-2">
                {programmeDay.slots.map((slot) => (
                  <button
                    key={slot.typeSlug}
                    type="button"
                    onClick={() => swapIn(slot.typeSlug)}
                    disabled={outcome.kind === "busy"}
                    className="rounded-xl border border-brand-gold/25 px-3 py-1.5 text-sm text-brand-cream/85 hover:bg-brand-gold/10 disabled:opacity-50"
                  >
                    بدل {slot.nameAr || slot.typeSlug}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-brand-cream/70">
              <input
                type="checkbox"
                checked={active}
                disabled={!canManage}
                onChange={(event) => setActive(event.target.checked)}
              />
              هذا النوع يعمل
            </label>
            {canManage ? (
              <button
                type="button"
                onClick={save}
                disabled={outcome.kind === "busy"}
                className="rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-4 py-2 text-sm font-bold text-brand-gold disabled:opacity-50"
              >
                {outcome.kind === "busy" ? "جارٍ الحفظ…" : "احفظ"}
              </button>
            ) : null}
            {outcome.kind === "ok" ? <span className="text-sm text-emerald-200">{outcome.text}</span> : null}
            {outcome.kind === "error" ? <span className="text-sm text-red-200">{outcome.text}</span> : null}
          </div>

          <p className="text-[11px] leading-5 text-brand-cream/40">
            المصنع يقرأ الخانات الستة كلها الآن: الخطة والقالب والخلفية وأوقات النشر ومهلة التوليد والهدف
            اليومي. لا خانة على هذه الصفحة محفوظة بلا قارئ.
          </p>
        </div>
      ) : null}
    </article>
  );
}
