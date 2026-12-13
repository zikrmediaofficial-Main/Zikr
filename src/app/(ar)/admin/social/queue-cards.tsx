"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { PlatformStateStrip } from "@/features/admin/components/platform-state-strip";
import {
  QA_CHECK_LABELS,
  STATUS_CLASSES,
  STATUS_LABELS,
  STATUS_ORDER,
  facebookReelsDeferredUntil,
  facebookReelsInsightsSummary,
  formatDeferredAt,
  isVideoQueueItem,
  platformStateEntries,
  youtubeInsightsSummary,
} from "./queue-row-view";
import type { QueueItem, Status } from "./social-client";

/**
 * The queue as phone cards, as its own component.
 *
 * The table and these cards render the same rows, and while the cards lived in the screen's own JSX
 * every row value was evaluated twice: once below the table's panel boundary and once above every
 * boundary. That is not theoretical. A row whose title could not be rendered blanked the page even
 * though the table was wrapped, because the phone cards read the same title in the screen's render.
 * One panel, one component, one place for the throw to land.
 */
export function QueueCards({
  items,
  selected,
  busy,
  loading,
  insightsGranted,
  onToggleSelect,
}: {
  items: readonly QueueItem[];
  selected: readonly string[];
  busy: boolean;
  loading: boolean;
  insightsGranted: boolean;
  onToggleSelect: (id: string) => void;
}) {
  return (
      <div className="space-y-2 sm:hidden">
        {items.map(item => {
          const status = STATUS_ORDER.includes(item.status as Status)
            ? (item.status as Status)
            : "failed";
          const deferredAt = facebookReelsDeferredUntil(item);
          const selectable = status === "failed" || status === "partial" || (status === "queued" && (!isVideoQueueItem(item) || item.videoApproval?.approved === true));
          return (
            <AdminCard key={item.id} className="space-y-3">
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  disabled={!selectable || busy}
                  onChange={() => onToggleSelect(item.id)}
                  aria-label={`تحديد ${item.title}`}
                  className="mt-1"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="break-words text-sm font-semibold leading-6 text-brand-cream">{item.title}</h3>
                  <p className="mt-1 text-xs text-brand-cream/50">{item.content_type}</p>
                  <div className="mt-2">
                    <PlatformStateStrip entries={platformStateEntries(item, deferredAt)} />
                  </div>
                  <p className="mt-1 text-xs text-brand-cream/55">{[youtubeInsightsSummary(item), facebookReelsInsightsSummary(item, insightsGranted)].filter(value => value !== "—").join(" · ")}</p>
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-1 text-[11px] ${STATUS_CLASSES[status]}`}>
                  {deferredAt && status === "partial" ? "نشر جزئي — Reels مؤجل" : STATUS_LABELS[status]}
                </span>
              </div>
              <div className="space-y-1 border-t border-brand-gold/10 pt-2 text-xs leading-5">
                <p className="text-brand-cream/45">الموعد: <span dir="ltr">{item.scheduled_at ?? "فوري"}</span></p>
                {item.videoApproval && !item.videoApproval.approved && (
                  <div className="space-y-1 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-brand-cream/60">
                    <p className="font-semibold">موقوف — فحوص الجودة الآلية غير مكتملة</p>
                    <p>{item.videoApproval.reason}</p>
                    {!!item.videoApproval.missingChecks.length && <p className="text-[11px]">الناقص: {item.videoApproval.missingChecks.map(key => QA_CHECK_LABELS[key] ?? key).join("، ")}</p>}
                    <Link href="/admin/video/requests" className="inline-flex font-semibold text-brand-gold underline underline-offset-2">عرض تشخيص فحوص الفيديو</Link>
                  </div>
                )}
                {deferredAt && <p className="break-words text-amber-300/80">مؤجل تلقائيًا حتى {formatDeferredAt(deferredAt)}</p>}
                {item.error_message && !(/Facebook Reels publishing paused by provider cooldown until/i.test(item.error_message)) && <p className="break-words text-red-300/80">الخطأ: {item.error_message}</p>}
              </div>
            </AdminCard>
          );
        })}
        {!loading && items.length === 0 && (
          <p className="rounded-xl border border-brand-gold/10 p-8 text-center text-sm text-brand-cream/40">
            لا توجد عناصر مطابقة.
          </p>
        )}
      </div>
  );
}
