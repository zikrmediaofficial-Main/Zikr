"use client";

import { useMemo, useState } from "react";

import {
  VIDEO_COMPOSITION_CLAMPS,
  VIDEO_COMPOSITION_FIXED,
  paginateCaptionText,
  resolveVideoComposition,
  videoCompositionKey,
  type VideoCompositionTuning,
} from "@/features/videos/services/video-composition";

/**
 * ضبط الشكل — every look number, with a frame that redraws as you move it.
 *
 * The preview is not a mock-up: it calls the same resolveVideoComposition the
 * renderer calls, with the same seed rules, so the panel edges, the accent bar,
 * the text block and the caption band you see are the ones the render will use.
 * What it cannot show is the background footage, the camera path and the motion,
 * so it is labelled as the layout, not the video.
 */

type Props = {
  category: string;
  categoryLabel: string;
  audience: "general" | "kids";
  format: "vertical" | "horizontal";
  title: string;
  sampleText: string;
  tuning: VideoCompositionTuning;
  onChange: (patch: Partial<VideoCompositionTuning>) => void;
  onReset: () => void;
  /** The look already saved for this category, if any. */
  savedDefault?: VideoCompositionTuning | null;
  onSaveDefault?: (tuning: VideoCompositionTuning) => Promise<{
    ok: boolean;
    previous?: VideoCompositionTuning | null;
    error?: string;
  }>;
};

const TUNING_LABELS: Record<string, string> = {
  accentHex: "لون الشريط والنص",
  panelHex: "لون اللوحة",
  panelOpacity: "شفافية اللوحة",
  panelWidth: "عرض اللوحة",
  panelHeight: "ارتفاع اللوحة",
  panelY: "موضع اللوحة رأسيًا",
  bodyY: "موضع النص رأسيًا",
  lineChars: "حروف السطر",
  linesPerPage: "أسطر الصفحة",
  titleSize: "حجم العنوان",
  bodySize: "حجم النص",
  contrast: "التباين",
  saturation: "التشبع",
  cameraPath: "حركة الكاميرا",
  zoom: "سرعة التقريب",
};

function describeChanges(
  previous: VideoCompositionTuning | null | undefined,
  next: VideoCompositionTuning
): string[] {
  return Object.keys(next)
    .filter(key => {
      const before = (previous as Record<string, unknown> | null | undefined)?.[key];
      return before !== (next as Record<string, unknown>)[key];
    })
    .map(key => {
      const before = (previous as Record<string, unknown> | null | undefined)?.[key];
      const after = (next as Record<string, unknown>)[key];
      const label = TUNING_LABELS[key] ?? key;
      return before === undefined
        ? `${label}: لم يكن محفوظًا ← ${String(after)}`
        : `${label}: ${String(before)} ← ${String(after)}`;
    });
}

type SliderKey = keyof typeof VIDEO_COMPOSITION_CLAMPS;

const SLIDERS: Array<{ key: SliderKey; label: string; unit?: string; decimals?: number }> = [
  { key: "panelOpacity", label: "شفافية اللوحة" },
  { key: "panelWidth", label: "عرض اللوحة" },
  { key: "panelHeight", label: "ارتفاع اللوحة" },
  { key: "panelY", label: "موضع اللوحة رأسيًا" },
  { key: "bodyY", label: "موضع النص رأسيًا" },
  { key: "lineChars", label: "حروف السطر" },
  { key: "linesPerPage", label: "أسطر الصفحة" },
  { key: "titleSize", label: "حجم العنوان" },
  { key: "bodySize", label: "حجم النص" },
  { key: "contrast", label: "التباين" },
  { key: "saturation", label: "التشبع" },
];

const CAMERA_LABELS: Array<{ value: NonNullable<VideoCompositionTuning["cameraPath"]>; label: string }> = [
  { value: "auto", label: "تلقائي حسب الفيديو" },
  { value: "center", label: "ثابت في المنتصف" },
  { value: "left-to-right", label: "من اليسار لليمين" },
  { value: "right-to-left", label: "من اليمين لليسار" },
  { value: "top-to-bottom", label: "من أعلى لأسفل" },
  { value: "bottom-to-top", label: "من أسفل لأعلى" },
];

const ZOOM_LABELS: Array<{ value: NonNullable<VideoCompositionTuning["zoom"]>; label: string }> = [
  { value: "auto", label: "تلقائي" },
  { value: "off", label: "شبه ثابت" },
  { value: "slow", label: "بطيء" },
  { value: "fast", label: "أسرع" },
];

export default function LookSettingsPanel({
  category,
  categoryLabel,
  audience,
  format,
  title,
  sampleText,
  tuning,
  onChange,
  onReset,
  savedDefault,
  onSaveDefault,
}: Props) {
  const [saveState, setSaveState] = useState<{
    status: "idle" | "saving" | "saved" | "error";
    previous?: VideoCompositionTuning | null;
    error?: string;
  }>({ status: "idle" });
  const isVertical = format === "vertical";
  const width = isVertical ? 1080 : 1920;
  const height = isVertical ? 1920 : 1080;

  const profile = useMemo(
    () =>
      resolveVideoComposition({
        category,
        audience,
        seed: "studio-preview",
        width,
        height,
        template: {
          composition: { categories: { [videoCompositionKey(category, audience)]: tuning } },
        },
      }),
    [category, audience, tuning, width, height]
  );

  const frameWidth = isVertical ? 232 : 372;
  const scale = frameWidth / width;
  const frameHeight = Math.round(height * scale);
  const pages = paginateCaptionText(sampleText || "نص الآية أو الحديث يظهر هنا بخط القالب.", profile.lineChars, profile.linesPerPage);
  const firstPage = pages[0] ?? "";
  const lines = firstPage.split("\\N");
  const currentValue = (key: SliderKey): number => {
    const explicit = tuning[key];
    if (typeof explicit === "number") return explicit;
    switch (key) {
      case "panelOpacity":
        return profile.panelOpacity;
      case "panelWidth":
        return profile.panelPixelWidth / width;
      case "panelHeight":
        return profile.panelPixelHeight / height;
      case "panelY":
        return profile.panelTop / height;
      case "bodyY":
        return profile.bodyAnchorY / height;
      case "lineChars":
        return profile.lineChars;
      case "linesPerPage":
        return profile.linesPerPage;
      case "titleSize":
        return profile.titleFontSize;
      case "bodySize":
        return profile.bodyFontSize;
      case "contrast":
        return profile.contrast;
      case "saturation":
        return profile.saturation;
    }
  };

  const atBound = (key: SliderKey) => {
    const clamp = VIDEO_COMPOSITION_CLAMPS[key];
    const value = tuning[key];
    return typeof value === "number" && (value <= clamp.min || value >= clamp.max);
  };

  return (
    <div className="space-y-4" dir="rtl" role="group" aria-label="ضبط الشكل">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
            ضبط الشكل
          </p>
          <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
            كل رقم هنا يصل إلى الرندر كما هو. المعاينة تستخدم نفس دالة التخطيط التي
            يستخدمها العامل، فهي تُظهر اللوحة والنص لا الخلفية المتحركة.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="rounded-lg border px-2.5 py-1 text-[11px]"
          style={{ borderColor: "var(--s-line-strong)", color: "var(--s-accent-strong)" }}
        >
          إعادة إلى القالب الافتراضي
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
        <div className="space-y-2">
          <div
            aria-label="معاينة تخطيط الفيديو"
            role="img"
            className="relative overflow-hidden rounded-xl border"
            style={{
              width: frameWidth,
              height: frameHeight,
              borderColor: "var(--s-line-strong)",
              background: `linear-gradient(160deg, #${profile.panelHex} 0%, #0b2f2a 60%, #123c34 100%)`,
              filter: `contrast(${profile.contrast}) saturate(${profile.saturation})`,
            }}
          >
            <div
              className="absolute"
              style={{
                left: profile.panelLeft * scale,
                top: profile.panelTop * scale,
                width: profile.panelPixelWidth * scale,
                height: profile.panelPixelHeight * scale,
                background: `#${profile.panelHex}`,
                opacity: profile.panelOpacity,
                borderRadius: 6,
                border: "1px dashed rgba(246,240,229,0.45)",
              }}
            />
            <div
              className="absolute"
              style={{
                left: profile.panelLeft * scale,
                top: profile.panelTop * scale,
                width: profile.panelPixelWidth * scale,
                height: Math.max(2, profile.accentThickness * scale),
                background: `#${profile.accentHex}`,
                borderRadius: 3,
              }}
            />
            <div
              className="absolute text-center"
              style={{
                left: 0,
                right: 0,
                top: profile.titleY * scale,
                fontSize: Math.max(7, profile.titleFontSize * scale),
                color: `#${profile.accentHex}`,
                lineHeight: 1.25,
              }}
            >
              {title.trim() || "عنوان الفيديو"}
            </div>
            <div
              className="absolute text-center"
              style={{
                left: profile.panelLeft * scale,
                width: profile.panelPixelWidth * scale,
                top: profile.bodyAnchorY * scale - (lines.length * profile.bodyFontSize * 1.35 * scale) / 2,
                fontSize: Math.max(7, profile.bodyFontSize * scale),
                lineHeight: 1.35,
                color: "#F6F0E5",
                fontFamily: `"${profile.fontFamily}", "Noto Naskh Arabic", serif`,
                whiteSpace: "pre-wrap",
              }}
            >
              {lines.join("\n")}
            </div>
            <span
              className="absolute bottom-1 left-0 right-0 text-center text-[8px]"
              style={{ color: "rgba(246,240,229,0.55)" }}
            >
              معاينة التخطيط — {isVertical ? "9:16" : "16:9"} · {profile.key}
            </span>
          </div>
          <p className="text-[10px] leading-4" style={{ color: "var(--s-ink-faint)" }}>
            الصفحة 1 من {pages.length} · {profile.lineChars} حرفًا في السطر ·{" "}
            {profile.linesPerPage} أسطر · مسار الكاميرا: {profile.cameraPath}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
            لون الشريط والنص
            <span className="mt-1 flex items-center gap-2">
              <input
                type="color"
                value={tuning.accentHex ?? `#${profile.accentHex}`}
                onChange={event => onChange({ accentHex: event.target.value.toUpperCase() })}
                className="h-8 w-12 cursor-pointer rounded border"
                style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)" }}
              />
              <code className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                {tuning.accentHex ?? `#${profile.accentHex}`}
              </code>
            </span>
          </label>
          <label className="text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
            لون اللوحة
            <span className="mt-1 flex items-center gap-2">
              <input
                type="color"
                value={tuning.panelHex ?? `#${profile.panelHex}`}
                onChange={event => onChange({ panelHex: event.target.value.toUpperCase() })}
                className="h-8 w-12 cursor-pointer rounded border"
                style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)" }}
              />
              <code className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                {tuning.panelHex ?? `#${profile.panelHex}`}
              </code>
            </span>
          </label>

          {SLIDERS.map(item => {
            const clamp = VIDEO_COMPOSITION_CLAMPS[item.key];
            const current = currentValue(item.key);
            const decimals = clamp.step < 1 ? 2 : 0;
            return (
              <label
                key={item.key}
                className="block min-w-0 text-[11px]"
                style={{ color: "var(--s-ink-soft)" }}
                title={clamp.reason}
              >
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="truncate">{item.label}</span>
                  <code className="shrink-0" style={{ color: "var(--s-ink-faint)" }}>
                    {current.toFixed(decimals)}
                  </code>
                </span>
                <input
                  type="range"
                  min={clamp.min}
                  max={clamp.max}
                  step={clamp.step}
                  value={current}
                  onChange={event => onChange({ [item.key]: Number(event.target.value) } as Partial<VideoCompositionTuning>)}
                  className="mt-1 w-full"
                  style={{ accentColor: "var(--s-accent)" }}
                />
                <span className="mt-0.5 block text-[10px] leading-4" style={{ color: atBound(item.key) ? "var(--s-warn)" : "var(--s-ink-faint)" }}>
                  {atBound(item.key)
                    ? `عند الحد — ${clamp.reason}`
                    : `${clamp.min} إلى ${clamp.max}`}
                </span>
              </label>
            );
          })}

          <label className="text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
            حركة الكاميرا
            <select
              value={tuning.cameraPath ?? "auto"}
              onChange={event => onChange({ cameraPath: event.target.value as VideoCompositionTuning["cameraPath"] })}
              className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
              style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)", color: "var(--s-ink)" }}
            >
              {CAMERA_LABELS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
            سرعة التقريب
            <select
              value={tuning.zoom ?? "auto"}
              onChange={event => onChange({ zoom: event.target.value as VideoCompositionTuning["zoom"] })}
              className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
              style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)", color: "var(--s-ink)" }}
            >
              {ZOOM_LABELS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {onSaveDefault && (
        <div
          className="rounded-xl border px-3 py-2.5"
          style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel-sunk)" }}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold" style={{ color: "var(--s-ink)" }}>
                الشكل الافتراضي — {categoryLabel}
              </p>
              <p className="mt-0.5 text-[10px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                {savedDefault && Object.keys(savedDefault).length
                  ? `محفوظ الآن: ${Object.keys(savedDefault).length} ضبطًا. فيديوهات الأتمتة من هذا النوع ترسم به.`
                  : "لا يوجد افتراضي محفوظ لهذا النوع؛ فيديوهات الأتمتة ترسم بأرقام القالب الأصلية."}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {savedDefault && Object.keys(savedDefault).length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange(savedDefault)}
                  className="rounded-lg border px-2.5 py-1 text-[11px]"
                  style={{ borderColor: "var(--s-line-strong)", color: "var(--s-ink-soft)" }}
                >
                  استخدم المحفوظ
                </button>
              )}
              <button
                type="button"
                disabled={saveState.status === "saving" || Object.keys(tuning).length === 0}
                onClick={async () => {
                  setSaveState({ status: "saving" });
                  const result = await onSaveDefault(tuning);
                  setSaveState(
                    result.ok
                      ? { status: "saved", previous: result.previous ?? null }
                      : { status: "error", error: result.error ?? "تعذر الحفظ." }
                  );
                }}
                className="rounded-lg border px-2.5 py-1 text-[11px] font-bold disabled:opacity-50"
                style={{
                  borderColor: "var(--s-accent)",
                  background: "var(--s-accent-soft)",
                  color: "var(--s-accent-strong)",
                }}
              >
                {saveState.status === "saving" ? "جارٍ الحفظ…" : `احفظ كافتراضي لـ${categoryLabel}`}
              </button>
            </div>
          </div>
          {saveState.status === "saved" && (
            <div className="mt-2 rounded-lg border px-2.5 py-2" style={{ borderColor: "var(--s-good)", background: "var(--s-good-bg)" }}>
              <p className="text-[10px] font-bold" style={{ color: "var(--s-good)" }}>
                حُفظ لـ{categoryLabel}. القيمة التي استُبدلت:
              </p>
              {describeChanges(saveState.previous, tuning).length ? (
                <ul className="mt-1 list-disc space-y-0.5 pr-4 text-[10px] leading-4" style={{ color: "var(--s-ink-soft)" }}>
                  {describeChanges(saveState.previous, tuning).map(line => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                  {saveState.previous ? "لم يتغير شيء عن المحفوظ." : "لم يكن هناك افتراضي محفوظ لهذا النوع."}
                </p>
              )}
            </div>
          )}
          {saveState.status === "error" && (
            <p className="mt-2 text-[10px]" style={{ color: "var(--s-bad)" }}>
              {saveState.error}
            </p>
          )}
        </div>
      )}

      <div
        className="rounded-xl border px-3 py-2.5"
        style={{ borderColor: "var(--s-line)", background: "var(--s-panel-sunk)" }}
      >
        <p className="text-[11px] font-bold" style={{ color: "var(--s-ink)" }}>
          أرقام لا تُترك لك، وسببها
        </p>
        <ul className="mt-1 list-disc space-y-1 pr-4 text-[10px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
          {VIDEO_COMPOSITION_FIXED.map(item => (
            <li key={item.field}>
              <span style={{ color: "var(--s-ink-soft)" }}>{item.label}:</span> {item.reason}
            </li>
          ))}
          <li>
            <span style={{ color: "var(--s-ink-soft)" }}>التباين والتشبع والشفافية:</span> مقيدة
            بحدود الفحص الآلي، وخارجها يُرفض الإطار بعد الرندر لا قبله.
          </li>
        </ul>
      </div>
    </div>
  );
}
