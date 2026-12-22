"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { redirectToAdminStepUp } from "@/features/admin/utils/step-up-client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { quranAyahLabel } from "@/features/videos/data/curated-quran-collections";

/**
 * الفيديوهات المحفوظة — the videos the studio has already made.
 *
 * The studio used to show only what it was about to build: the approved scenes
 * you pick inside a step. Everything already made lived in the queue page, so
 * reopening or reusing an earlier video meant leaving the studio. This section
 * lists the saved requests with their status, drafts included, and hands one
 * back to the form so it can be opened, reused or sent again.
 */

export type SavedVideoStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "retry_wait"
  | "cancelled"
  | "needs_source"
  | "needs_replacement";

export type SavedVideoRow = {
  id: string;
  title: string;
  description?: string | null;
  category: string;
  status: SavedVideoStatus;
  created_at: string;
  updated_at?: string;
  video_url?: string | null;
  thumbnail_url?: string | null;
  youtube_id?: string | null;
  facebook_id?: string | null;
  source_id?: string | null;
  template_version?: string | null;
  error_message?: string | null;
  stale_processing?: boolean;
  content?: unknown;
};

const STATUS: Record<SavedVideoStatus, { label: string; ink: string; bg: string }> = {
  pending: { label: "بانتظار التوليد", ink: "var(--s-warn)", bg: "var(--s-warn-bg)" },
  processing: { label: "قيد التوليد", ink: "var(--s-accent-strong)", bg: "var(--s-accent-soft)" },
  completed: { label: "مكتمل", ink: "var(--s-good)", bg: "var(--s-good-bg)" },
  failed: { label: "فشل", ink: "var(--s-bad)", bg: "var(--s-bad-bg)" },
  retry_wait: { label: "بانتظار إعادة المحاولة", ink: "var(--s-warn)", bg: "var(--s-warn-bg)" },
  cancelled: { label: "ملغي", ink: "var(--s-ink-faint)", bg: "var(--s-panel-sunk)" },
  // A content gap, not a fault: the row has no published source, and no retry changes that.
  needs_source: { label: "بحاجة إلى مصدر", ink: "var(--s-warn)", bg: "var(--s-warn-bg)" },
  // A handmade film the QA refused: nothing in the pipeline can fix it, a person replaces the film.
  needs_replacement: { label: "بحاجة إلى استبدال الفيلم", ink: "var(--s-warn)", bg: "var(--s-warn-bg)" },
};

const CATEGORY_LABELS: Record<string, string> = {
  quran: "فيديو قرآن",
  hadith: "حديث شريف",
  dua: "دعاء",
  adhkar: "أذكار",
  story: "قصة موثقة",
  other: "رسالة عامة",
};

type Filter = "all" | "open" | "done" | "failed";

type ServerStatusCounts = {
  all: number;
  open: number;
  done: number;
  failed: number;
  includesHiddenAudience?: boolean;
};

const FILTERS: Array<{ id: Filter; label: string; statuses?: SavedVideoStatus[] }> = [
  { id: "all", label: "الكل" },
  { id: "open", label: "مسودات قيد العمل", statuses: ["pending", "processing", "retry_wait"] },
  { id: "done", label: "مكتملة", statuses: ["completed"] },
  { id: "failed", label: "تحتاج مراجعة", statuses: ["failed", "cancelled", "needs_source", "needs_replacement"] },
];

const AR_DATE = new Intl.DateTimeFormat("ar-EG", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function formatWhen(value: string | null | undefined) {
  if (!value) return "";
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return "";
  return AR_DATE.format(at);
}

type Draft = {
  title: string;
  description: string;
  format: "vertical" | "horizontal";
  hookStyle: "balanced" | "question" | "reflection" | "action";
};

const HOOK_LABELS: Array<{ value: Draft["hookStyle"]; label: string }> = [
  { value: "balanced", label: "متوازن" },
  { value: "question", label: "سؤال" },
  { value: "reflection", label: "تأمل" },
  { value: "action", label: "خطوة عملية" },
];

/** The categories whose text the render can re-read from its own source. */
const REGENERABLE = new Set(["quran", "hadith", "dua", "adhkar", "story"]);

export default function SavedVideosPanel({
  onReuse,
  refreshKey = 0,
  limit = 24,
}: {
  onReuse: (row: SavedVideoRow) => void;
  /** Bumped by the studio after it creates a request, so the list re-reads. */
  refreshKey?: number;
  limit?: number;
}) {
  const [rows, setRows] = useState<SavedVideoRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  // Whole-queue counts from the server. The chips used to count the loaded page,
  // which read "all (24)" while the queue held 71 and hid failures past page one.
  const [statusCounts, setStatusCounts] = useState<ServerStatusCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [manualTick, setManualTick] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowMessage, setRowMessage] = useState<{ id: string; text: string; ok: boolean } | null>(null);

  const load = useCallback(
    (signal: AbortSignal) =>
      fetch(`/api/admin/videos?limit=${limit}`, { cache: "no-store", signal })
        .then(async response => {
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || "تعذر تحميل الفيديوهات المحفوظة.");
          if (Array.isArray(data.requests)) setRows(data.requests as SavedVideoRow[]);
          if (typeof data.total === "number") setTotal(data.total);
          if (data.statusCounts && typeof data.statusCounts.all === "number") {
            setStatusCounts(data.statusCounts as ServerStatusCounts);
          }
        })
        .catch(cause => {
          if (!signal.aborted)
            setError(cause instanceof Error ? cause.message : "تعذر تحميل الفيديوهات المحفوظة.");
        }),
    [limit]
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void load(controller.signal).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [load, refreshKey, manualTick]);

  const loadedCounts = useMemo(() => {
    const tally: Record<Filter, number> = { all: rows.length, open: 0, done: 0, failed: 0 };
    for (const row of rows) {
      for (const item of FILTERS) {
        if (item.statuses?.includes(row.status)) tally[item.id] += 1;
      }
    }
    return tally;
  }, [rows]);
  // When the server could not count, the chips count the loaded page and say so,
  // rather than presenting a page-sized number as the size of the queue.
  const countsAreLoadedOnly = statusCounts === null;
  const counts: Record<Filter, number> = statusCounts
    ? { all: statusCounts.all, open: statusCounts.open, done: statusCounts.done, failed: statusCounts.failed }
    : loadedCounts;

  const visible = useMemo(() => {
    const active = FILTERS.find(item => item.id === filter);
    if (!active?.statuses) return rows;
    return rows.filter(row => active.statuses!.includes(row.status));
  }, [rows, filter]);

  function openEditor(row: SavedVideoRow) {
    const settings = row.content && typeof row.content === "object" ? (row.content as Record<string, unknown>) : {};
    setEditingId(row.id);
    setRowMessage(null);
    setDraft({
      title: row.title ?? "",
      description: row.description ?? "",
      format: settings.videoFormat === "horizontal" ? "horizontal" : "vertical",
      hookStyle:
        settings.hookStyle === "question" ||
        settings.hookStyle === "reflection" ||
        settings.hookStyle === "action"
          ? settings.hookStyle
          : "balanced",
    });
  }

  async function regenerate(row: SavedVideoRow) {
    if (!draft) return;
    setBusy(true);
    setRowMessage(null);
    try {
      const settings = row.content && typeof row.content === "object" ? (row.content as Record<string, unknown>) : {};
      const response = await fetch("/api/admin/videos/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: draft.title.trim(),
          description: draft.description.trim(),
          category: row.category,
          sourceId: row.source_id ?? undefined,
          content: {
            ...settings,
            workflow: "ai-video-studio",
            renderer: "template",
            videoFormat: draft.format,
            hookStyle: draft.hookStyle,
            resolution: draft.format === "vertical" ? "1080x1920" : "1920x1080",
            regeneratedFrom: row.id,
          },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر إنشاء الطلب الجديد.");
      setRowMessage({ id: row.id, text: "تم إنشاء طلب جديد من هذا الفيديو. سيبقى الأصل كما هو.", ok: true });
      setEditingId(null);
      setDraft(null);
      setManualTick(tick => tick + 1);
    } catch (cause) {
      setRowMessage({
        id: row.id,
        text: cause instanceof Error ? cause.message : "تعذر إنشاء الطلب الجديد.",
        ok: false,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="الفيديوهات المحفوظة"
      className="rounded-2xl border p-4 sm:p-5"
      style={{ borderColor: "var(--s-line)", background: "var(--s-panel)" }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold" style={{ color: "var(--s-ink)" }}>
            الفيديوهات المحفوظة
          </h2>
          <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
            كل طلب أنشأه الاستوديو، بما فيه المسودات التي لم تكتمل. افتح واحدًا في
            الطابور، أو استرجع إعداداته لتبدأ منها.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
            {total !== null
              ? `يعرض ${rows.length} من ${total}`
              : loading
                ? "جارٍ العد…"
                : `${rows.length} طلبًا`}
          </span>
          <button
            type="button"
            onClick={() => setManualTick(tick => tick + 1)}
            className="rounded-lg border px-2.5 py-1 text-[11px] transition"
            style={{ borderColor: "var(--s-line-strong)", color: "var(--s-accent-strong)" }}
          >
            تحديث
          </button>
          <Link
            href="/admin/video/requests"
            className="rounded-lg border px-2.5 py-1 text-[11px] transition"
            style={{ borderColor: "var(--s-line-strong)", color: "var(--s-accent-strong)" }}
          >
            الطابور الكامل
          </Link>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="تصفية بالفيديو">
        {FILTERS.map(item => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.id)}
              className="rounded-full border px-3 py-1 text-[11px] transition"
              style={{
                borderColor: active ? "var(--s-accent)" : "var(--s-line)",
                background: active ? "var(--s-accent-soft)" : "transparent",
                color: active ? "var(--s-accent-strong)" : "var(--s-ink-soft)",
              }}
            >
              {countsAreLoadedOnly
                ? `${item.label} (…)`
                : `${item.label} (${counts[item.id]})`}
            </button>
          );
        })}
      </div>

      {loading && (
        <p className="mt-3 text-[12px]" style={{ color: "var(--s-ink-faint)" }}>
          جارٍ تحميل الفيديوهات المحفوظة…
        </p>
      )}
      {error && (
        <p className="mt-3 text-[12px]" style={{ color: "var(--s-bad)" }}>
          {error}
        </p>
      )}
      {!loading && !error && visible.length === 0 && (
        <p className="mt-3 text-[12px]" style={{ color: "var(--s-ink-faint)" }}>
          {rows.length === 0
            ? "لا توجد فيديوهات محفوظة بعد. أول طلب ترسله سيظهر هنا."
            : total !== null && rows.length < total && (counts[filter] ?? 0) > 0
              // The chip counts the whole queue but the panel holds one page, so an
              // empty list here means "not on this page", not "none exist".
              ? `لا يوجد من هذه الحالة في الصفحة المحمّلة (${rows.length} من ${total}). افتح الطابور الكامل للوصول إلى الباقي.`
              : "لا يوجد فيديو في هذه الحالة."}
        </p>
      )}

      <ul className="mt-3 space-y-2">
        {visible.map(row => {
          const status = STATUS[row.status] ?? STATUS.pending;
          const categoryLabel = CATEGORY_LABELS[row.category] ?? row.category;
          const verse = row.source_id ? /^quran:(\d+):(\d+)$/.exec(row.source_id) : null;
          // A Quran row names its verse; other source ids are internal keys and
          // mean nothing to the operator, so the category label carries those.
          const verseLabel = verse
            ? quranAyahLabel({ surahId: Number(verse[1]), ayahNumber: Number(verse[2]) })
            : null;
          return (
            <li
              key={row.id}
              className="rounded-xl border px-3 py-2.5"
              style={{ borderColor: "var(--s-line)", background: "var(--s-panel-sunk)" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                {/* basis-full keeps the title on its own line below sm. With only
                    min-w-0 the text block could shrink to nothing and the buttons
                    take the row, which is how a phone lost the titles entirely. */}
                <div className="min-w-0 basis-full sm:basis-auto">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13px] font-bold" style={{ color: "var(--s-ink)" }}>
                      {row.title}
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{ background: status.bg, color: status.ink }}
                    >
                      {status.label}
                    </span>
                    {row.stale_processing && (
                      <span className="text-[10px]" style={{ color: "var(--s-warn)" }}>
                        متأخر
                      </span>
                    )}
                  </div>
                  <p className="mt-1 flex flex-wrap gap-x-1.5 text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                    <span className="whitespace-nowrap">{categoryLabel}</span>
                    {verseLabel && <span className="whitespace-nowrap">· {verseLabel}</span>}
                    {row.template_version && (
                      // A template version is one long unbreakable token (قالب manuscript-library@1+renderer:2026-11-21-...).
                      // With whitespace-nowrap it pushed the whole page 25px wider than a 390px phone, so the
                      // studio scrolled sideways. It wraps now, and only where it has to.
                      <span className="min-w-0" style={{ overflowWrap: "anywhere" }}>
                        · قالب {row.template_version}
                      </span>
                    )}
                    {row.created_at && (
                      <span className="whitespace-nowrap">· {formatWhen(row.created_at)}</span>
                    )}
                  </p>
                  {row.status === "failed" && row.error_message && (
                    <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-bad)" }}>
                      {row.error_message.slice(0, 160)}
                    </p>
                  )}
                </div>
                <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
                  {REGENERABLE.has(row.category) && row.source_id && (
                    <button
                      type="button"
                      onClick={() => (editingId === row.id ? (setEditingId(null), setDraft(null)) : openEditor(row))}
                      className="rounded-lg border px-2.5 py-1 text-[11px] font-bold transition"
                      style={{ borderColor: "var(--s-line-strong)", color: "var(--s-ink)" }}
                    >
                      {editingId === row.id ? "إغلاق" : "افتح للتعديل"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onReuse(row)}
                    className="rounded-lg border px-2.5 py-1 text-[11px] font-bold transition"
                    style={{
                      borderColor: "var(--s-accent)",
                      color: "var(--s-accent-strong)",
                      background: "var(--s-accent-soft)",
                    }}
                  >
                    إعادة الاستخدام
                  </button>
                  <Link
                    href="/admin/video/requests"
                    className="rounded-lg border px-2.5 py-1 text-[11px] transition"
                    style={{ borderColor: "var(--s-line-strong)", color: "var(--s-ink-soft)" }}
                  >
                    فتح في الطابور
                  </Link>
                  {row.video_url && (
                    <a
                      href={row.video_url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border px-2.5 py-1 text-[11px] transition"
                      style={{ borderColor: "var(--s-line-strong)", color: "var(--s-ink-soft)" }}
                    >
                      الفيديو
                    </a>
                  )}
                  {row.youtube_id && (
                    <a
                      href={`https://youtube.com/watch?v=${row.youtube_id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border px-2.5 py-1 text-[11px] transition"
                      style={{ borderColor: "var(--s-line-strong)", color: "var(--s-ink-soft)" }}
                    >
                      YouTube
                    </a>
                  )}
                </div>
              </div>

              {editingId === row.id && draft && (
                <div
                  data-testid="saved-video-editor"
                  className="mt-2 rounded-lg border px-2.5 py-2"
                  style={{ borderColor: "var(--s-accent)", background: "var(--s-accent-soft)" }}
                >
                  <p className="text-[10px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                    عدّل ما تريد ثم أعد التوليد: يُنشأ طلب جديد بنفس المصدر والإعدادات، ويبقى الأصل في مكانه.
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                      العنوان
                      <input
                        value={draft.title}
                        onChange={event => setDraft({ ...draft, title: event.target.value })}
                        className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                        style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                      />
                    </label>
                    <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                      الوصف
                      <input
                        value={draft.description}
                        onChange={event => setDraft({ ...draft, description: event.target.value })}
                        className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                        style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                      />
                    </label>
                    <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                      المقاس
                      <select
                        value={draft.format}
                        onChange={event => setDraft({ ...draft, format: event.target.value as Draft["format"] })}
                        className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                        style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                      >
                        <option value="vertical">9:16 — ريلز وشورتس</option>
                        <option value="horizontal">16:9 — يوتيوب</option>
                      </select>
                    </label>
                    <label className="text-[10px]" style={{ color: "var(--s-ink-soft)" }}>
                      الافتتاحية
                      <select
                        value={draft.hookStyle}
                        onChange={event => setDraft({ ...draft, hookStyle: event.target.value as Draft["hookStyle"] })}
                        className="mt-1 w-full rounded-lg border px-2 py-1.5 text-[12px]"
                        style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
                      >
                        {HOOK_LABELS.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busy || draft.title.trim().length < 3 || draft.description.trim().length < 5}
                      onClick={() => void regenerate(row)}
                      className="rounded-lg border px-3 py-1 text-[11px] font-bold disabled:opacity-50"
                      style={{ borderColor: "var(--s-accent)", background: "var(--s-accent)", color: "var(--s-accent-ink)" }}
                    >
                      {busy ? "جارٍ الإنشاء…" : "أعد التوليد بهذه التعديلات"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setDraft(null);
                      }}
                      className="rounded-lg border px-3 py-1 text-[11px]"
                      style={{ borderColor: "var(--s-line-strong)", color: "var(--s-ink-soft)" }}
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              )}

              {rowMessage?.id === row.id && (
                <p className="mt-1.5 text-[11px]" style={{ color: rowMessage.ok ? "var(--s-good)" : "var(--s-bad)" }}>
                  {rowMessage.text}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
