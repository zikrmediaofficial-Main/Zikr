"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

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
  | "cancelled";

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

const FILTERS: Array<{ id: Filter; label: string; statuses?: SavedVideoStatus[] }> = [
  { id: "all", label: "الكل" },
  { id: "open", label: "مسودات قيد العمل", statuses: ["pending", "processing", "retry_wait"] },
  { id: "done", label: "مكتملة", statuses: ["completed"] },
  { id: "failed", label: "تحتاج مراجعة", statuses: ["failed", "cancelled"] },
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [manualTick, setManualTick] = useState(0);

  const load = useCallback(
    (signal: AbortSignal) =>
      fetch(`/api/admin/videos?limit=${limit}`, { cache: "no-store", signal })
        .then(async response => {
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || "تعذر تحميل الفيديوهات المحفوظة.");
          if (Array.isArray(data.requests)) setRows(data.requests as SavedVideoRow[]);
          if (typeof data.total === "number") setTotal(data.total);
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

  const counts = useMemo(() => {
    const tally: Record<Filter, number> = { all: rows.length, open: 0, done: 0, failed: 0 };
    for (const row of rows) {
      for (const item of FILTERS) {
        if (item.statuses?.includes(row.status)) tally[item.id] += 1;
      }
    }
    return tally;
  }, [rows]);

  const visible = useMemo(() => {
    const active = FILTERS.find(item => item.id === filter);
    if (!active?.statuses) return rows;
    return rows.filter(row => active.statuses!.includes(row.status));
  }, [rows, filter]);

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
            {total !== null ? `${rows.length} من ${total}` : `${rows.length} طلبًا`}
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
              {item.label} ({counts[item.id]})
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
                <div className="min-w-0">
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
                      <span className="whitespace-nowrap">· قالب {row.template_version}</span>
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
                <div className="flex flex-wrap items-center gap-1.5">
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
            </li>
          );
        })}
      </ul>
    </section>
  );
}
