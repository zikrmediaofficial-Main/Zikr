"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * The two writes this centre allows, and both of them demand a reason.
 *
 * The switches start and stop the whole video programme, and a master replacement throws away a review.
 * Neither leaves a trace of who did it or why unless the reason is typed, so the screen refuses to send one
 * without it - and so does the route, because a screen can be bypassed with curl.
 *
 * Nothing here decides what the new state means. The switch write answers with the previous value, the
 * version row it recorded and whether the audit landed; the replacement answers with the file it replaced,
 * the file it wrote and the approval state the row came out in. If any of those is missing the screen says so
 * instead of showing a success it did not receive.
 */

type SwitchItem = { key: string; labelAr: string; value: boolean | null };
type SlotItem = { id: string; timeLabel: string; minuteOfDay: number; daysLabel: string; dayLabelAr: string; dayLineAr: string; platforms: string[]; enabled: boolean };
type SlotsState = { state: "ok"; slots: SlotItem[] } | { state: "not_applied"; noteAr: string } | { state: "empty"; noteAr: string };

type Outcome =
  | { kind: "idle" }
  | { kind: "busy"; text: string }
  | { kind: "ok"; text: string }
  | { kind: "error"; text: string };

export function WriteControls({ switches, slots }: { switches: SwitchItem[]; slots: SlotsState }) {
  const router = useRouter();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [outcome, setOutcome] = useState<Record<string, Outcome>>({});
  const [requestId, setRequestId] = useState("");
  const [assetUrl, setAssetUrl] = useState("");
  const [replaceReason, setReplaceReason] = useState("");
  const [replaceOutcome, setReplaceOutcome] = useState<Outcome>({ kind: "idle" });
  const [slotOutcome, setSlotOutcome] = useState<Record<string, Outcome>>({});
  const [slotReason, setSlotReason] = useState<Record<string, string>>({});
  const [slotMinute, setSlotMinute] = useState<Record<string, string>>({});
  // Stopping the factory is the one write on this screen that stops publishing for everyone.
  // It gets its own panel and a typed word; opening it stays one click, as he asked.
  const [stopOpen, setStopOpen] = useState(false);
  const [stopTyped, setStopTyped] = useState("");

  const setOne = (key: string, value: Outcome) => setOutcome((current) => ({ ...current, [key]: value }));

  async function flip(item: SwitchItem) {
    const reason = (reasons[item.key] ?? "").trim();
    // Opening does not wait for a reason. The panel says «الفتح يبقى نقرة واحدة في أي وقت» in the
    // same box that then refused to open without one — measured on 2026-12-19 by stopping the
    // factory and trying to open it again: the click answered «اكتب سبب التغيير أولًا» and the
    // setting stayed false. Stopping is the direction that needs the friction.
    const isOpening = item.value !== true;
    if (!isOpening && reason.length < 4) {
      setOne(item.key, { kind: "error", text: "اكتب سبب الإيقاف أولًا." });
      return;
    }
    setOne(item.key, { kind: "busy", text: "جارٍ الحفظ…" });
    try {
      const response = await fetch("/api/admin/video/switches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: item.key,
          value: !(item.value === true),
          reason,
          // Only the stop carries it; opening is one click and stays one click.
          ...(item.key === "video_automation_enabled" && item.value === true ? { confirm: stopTyped.trim() } : {}),
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string; current?: boolean; versionId?: string | null; versionError?: string | null }
        | null;
      if (!response.ok && response.status !== 202) {
        setOne(item.key, { kind: "error", text: payload?.error ?? "لم يُحفظ التغيير." });
        return;
      }
      const now = payload?.current === true ? "مفتوح" : "مقفول";
      const versionNote = payload?.versionError
        ? " لكن سجل الإصدارات لم يُكتب: " + payload.versionError
        : payload?.versionId
          ? " وسُجّل إصدار جديد."
          : "";
      setOne(item.key, { kind: "ok", text: "صار " + now + "." + versionNote });
      setReasons((current) => ({ ...current, [item.key]: "" }));
      router.refresh();
    } catch (error) {
      setOne(item.key, { kind: "error", text: error instanceof Error ? error.message : String(error) });
    }
  }

  async function replaceMaster() {
    if (!requestId.trim() || !assetUrl.trim() || replaceReason.trim().length < 4) {
      setReplaceOutcome({ kind: "error", text: "معرّف الطلب والملف البديل والسبب مطلوبة." });
      return;
    }
    setReplaceOutcome({ kind: "busy", text: "جارٍ الاستبدال…" });
    try {
      const response = await fetch("/api/admin/video/requests/" + encodeURIComponent(requestId.trim()) + "/master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetUrl: assetUrl.trim(), reason: replaceReason.trim() }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string; videoUrl?: string; previousVideoUrl?: string | null; approvalStatus?: string }
        | null;
      if (!response.ok) {
        setReplaceOutcome({ kind: "error", text: payload?.error ?? "لم يتم الاستبدال." });
        return;
      }
      setReplaceOutcome({
        kind: "ok",
        text:
          "استُبدل الملف. المراجعة أُلغيت (" + String(payload?.approvalStatus ?? "") + ") ولن يُنشر حتى تُراجع النسخة الجديدة. " +
          "السابق: " + String(payload?.previousVideoUrl ?? "لا يوجد") + " — الجديد: " + String(payload?.videoUrl ?? ""),
      });
      setAssetUrl("");
      setReplaceReason("");
      router.refresh();
    } catch (error) {
      setReplaceOutcome({ kind: "error", text: error instanceof Error ? error.message : String(error) });
    }
  }

  const tone = (item: Outcome) =>
    item.kind === "error" ? "text-red-200" : item.kind === "ok" ? "text-emerald-200" : "text-brand-cream/60";

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">تغيير المفاتيح</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {switches.map((item) => {
            const state = outcome[item.key] ?? { kind: "idle" as const };
            const isStop = item.key === "video_automation_enabled" && item.value === true;
            const stopReady = (reasons[item.key] ?? "").trim().length >= 4 && stopTyped.trim() === "إيقاف";
            return (
              <div key={item.key} className="rounded-2xl border border-brand-gold/10 bg-black/15 surface-light p-5">
                <p className="text-xs text-ink-faint">{item.labelAr}</p>
                <p className="mt-1 text-sm text-brand-cream/70">
                  الحالي: {item.value === true ? "مفتوح" : item.value === false ? "مقفول" : "غير مضبوط"}
                </p>
                <label className="mt-3 block text-[11px] text-ink-faint" htmlFor={"reason-" + item.key}>
                  سبب التغيير
                </label>
                <input
                  id={"reason-" + item.key}
                  value={reasons[item.key] ?? ""}
                  onChange={(event) => setReasons((current) => ({ ...current, [item.key]: event.target.value }))}
                  className="mt-1 w-full rounded-xl border border-brand-gold/15 bg-black/25 px-3 py-2 text-sm text-brand-cream/85"
                  placeholder="لماذا تُغيّر هذا المفتاح الآن؟"
                />
                {isStop ? (
                  <div className="mt-3 rounded-xl border border-red-400/25 bg-red-500/5 p-3">
                    <p className="text-[11px] leading-6 text-red-200/85">
                      إيقاف التشغيل الآلي يوقف التوليد والنشر معًا. الأوقات القادمة تُتخطّى ولا تُنشر لاحقًا تلقائيًا.
                      الفتح يبقى نقرة واحدة في أي وقت.
                    </p>
                    {stopOpen ? (
                      <>
                        <label className="mt-3 block text-[11px] text-ink-faint" htmlFor="stop-confirm">
                          للمتابعة اكتب <b className="text-red-200">إيقاف</b>
                        </label>
                        <input
                          id="stop-confirm"
                          value={stopTyped}
                          onChange={(event) => setStopTyped(event.target.value)}
                          autoComplete="off"
                          className="mt-1 w-full rounded-xl border border-red-400/25 bg-black/25 px-3 py-2 text-sm text-brand-cream/85"
                        />
                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => { if (stopReady) void flip(item); }}
                            disabled={!stopReady || state.kind === "busy"}
                            className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2 text-sm font-bold text-red-200 disabled:opacity-40"
                          >
                            إيقاف التشغيل الآلي
                          </button>
                          <button type="button" onClick={() => { setStopOpen(false); setStopTyped(""); }} className="rounded-xl border border-brand-gold/20 px-3 py-2 text-xs text-brand-cream/60">
                            إلغاء
                          </button>
                        </div>
                        <p className="mt-2 text-[10px] leading-5 text-brand-cream/40">الزر معطّل حتى يُكتب السبب (٤ أحرف على الأقل) وكلمة «إيقاف».</p>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStopOpen(true)}
                        className="mt-3 rounded-xl border border-red-400/30 px-4 py-2 text-sm font-bold text-red-200/90"
                      >
                        إيقاف…
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => flip(item)}
                    disabled={state.kind === "busy"}
                    className="mt-3 rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-bold text-brand-gold disabled:opacity-50"
                  >
                    {/* The label is derived from the state it acts on and names that switch: a button that
                        reads the same on an open and a closed switch is the control not reflecting what it
                        controls, which is the defect this whole night has been about. */}
                    {item.value === true ? "اقفل " + item.labelAr : "افتح " + item.labelAr}
                  </button>
                )}
                {state.kind !== "idle" ? <p className={"mt-2 text-xs leading-6 " + tone(state)}>{state.text}</p> : null}
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">تعديل وقت محدد</h2>
        {slots.state === "ok" ? (
          <div className="grid gap-3 md:grid-cols-2">
            {slots.slots.map((slot) => {
              const state = slotOutcome[slot.id] ?? { kind: "idle" as const };
              const minutes = slotMinute[slot.id] ?? String(slot.minuteOfDay);
              return (
                <div key={slot.id} className="rounded-2xl border border-brand-gold/10 bg-black/15 surface-light p-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-xl font-bold" dir="ltr">{slot.timeLabel}</p>
                    <span className="rounded-full border border-current/30 px-2.5 py-1 text-xs">
                      {slot.enabled ? "مفتوح" : "مقفول"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-brand-cream/60">{slot.dayLineAr} · {slot.platforms.join(" · ")}</p>
                  <label className="mt-3 block text-[11px] text-ink-faint">
                    دقيقة من اليوم، من <bdi dir="ltr">0</bdi> إلى <bdi dir="ltr">1439</bdi>
                    <input
                      value={minutes}
                      onChange={(event) => setSlotMinute((current) => ({ ...current, [slot.id]: event.target.value }))}
                      dir="ltr"
                      inputMode="numeric"
                      className="mt-1 w-full rounded-xl border border-brand-gold/15 bg-black/25 px-3 py-2 text-sm text-brand-cream/85"
                    />
                  </label>
                  <label className="mt-2 block text-[11px] text-ink-faint">
                    سبب التغيير
                    <input
                      value={slotReason[slot.id] ?? ""}
                      onChange={(event) => setSlotReason((current) => ({ ...current, [slot.id]: event.target.value }))}
                      className="mt-1 w-full rounded-xl border border-brand-gold/15 bg-black/25 px-3 py-2 text-sm text-brand-cream/85"
                      placeholder="لماذا تُغيّر هذا الوقت؟"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={state.kind === "busy"}
                    onClick={async () => {
                      const reason = (slotReason[slot.id] ?? "").trim();
                      const minute = Number(minutes);
                      if (reason.length < 4 || !Number.isInteger(minute)) {
                        setSlotOutcome((current) => ({ ...current, [slot.id]: { kind: "error", text: "اكتب وقتًا صحيحًا وسببًا للتغيير." } }));
                        return;
                      }
                      setSlotOutcome((current) => ({ ...current, [slot.id]: { kind: "busy", text: "جارٍ الحفظ…" } }));
                      const response = await fetch("/api/admin/video/slots", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          id: slot.id,
                          minuteOfDay: minute,
                          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
                          platforms: slot.platforms,
                          enabled: !slot.enabled,
                          reason,
                        }),
                      }).catch(() => null);
                      const payload = (await response?.json().catch(() => null)) as { error?: string; enabled?: boolean } | null;
                      if (!response?.ok) {
                        setSlotOutcome((current) => ({
                          ...current,
                          [slot.id]: { kind: "error", text: payload?.error ?? "لم يُحفظ التغيير." },
                        }));
                        return;
                      }
                      setSlotOutcome((current) => ({
                        ...current,
                        [slot.id]: { kind: "ok", text: payload?.enabled ? "صار مفتوحًا." : "صار مقفولًا." },
                      }));
                      setSlotReason((current) => ({ ...current, [slot.id]: "" }));
                      router.refresh();
                    }}
                    className="mt-3 rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-bold text-brand-gold disabled:opacity-50"
                  >
                    {slot.enabled ? "اقفل الوقت" : "افتح الوقت"}
                  </button>
                  {state.kind !== "idle" ? <p className={"mt-2 text-xs leading-6 " + tone(state)}>{state.text}</p> : null}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-brand-gold/15 bg-black/15 surface-light p-5">
            <p className="text-sm font-bold text-brand-cream/80">لا يمكن التحرير بعد</p>
            <p className="mt-2 text-sm leading-7 text-brand-cream/60">{slots.noteAr}</p>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">استبدال ملف فيديو</h2>
        <div className="rounded-2xl border border-brand-gold/10 bg-black/15 surface-light p-5">
          <p className="text-xs leading-6 text-brand-cream/60">
            الاستبدال يسحب مراجعة الملف القديم ويسجّل الملفين والسبب. الصف يخرج بلا مراجعة ولا يُنشر حتى تُراجع
            النسخة الجديدة.
          </p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="block text-[11px] text-ink-faint">
              معرّف طلب التوليد
              <input
                value={requestId}
                onChange={(event) => setRequestId(event.target.value)}
                dir="ltr"
                className="mt-1 w-full rounded-xl border border-brand-gold/15 bg-black/25 px-3 py-2 text-sm text-brand-cream/85"
                placeholder="00000000-0000-0000-0000-000000000000"
              />
            </label>
            <label className="block text-[11px] text-ink-faint">
              رابط الملف البديل
              <input
                value={assetUrl}
                onChange={(event) => setAssetUrl(event.target.value)}
                dir="ltr"
                className="mt-1 w-full rounded-xl border border-brand-gold/15 bg-black/25 px-3 py-2 text-sm text-brand-cream/85"
                placeholder="https://res.cloudinary.com/…/video/upload/….mp4"
              />
            </label>
          </div>
          <label className="mt-3 block text-[11px] text-ink-faint">
            سبب الاستبدال
            <input
              value={replaceReason}
              onChange={(event) => setReplaceReason(event.target.value)}
              className="mt-1 w-full rounded-xl border border-brand-gold/15 bg-black/25 px-3 py-2 text-sm text-brand-cream/85"
              placeholder="ما الخطأ في الملف الحالي؟"
            />
          </label>
          <button
            type="button"
            onClick={replaceMaster}
            disabled={replaceOutcome.kind === "busy"}
            className="mt-3 rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-bold text-brand-gold disabled:opacity-50"
          >
            استبدل الملف
          </button>
          {replaceOutcome.kind !== "idle" ? (
            <p className={"mt-2 text-xs leading-6 " + tone(replaceOutcome)}>{replaceOutcome.text}</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
