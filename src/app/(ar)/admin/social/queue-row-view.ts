// The row-level helpers the publishing queue shares between its table and its phone cards.
//
// They live here rather than in the screen because both renderings of a row need them, and a helper
// that only one of the two can reach is how the two drift apart. Types are imported as types only, so
// this module has no runtime dependency on the screen that imports it.
import type { PlatformStateEntry } from "@/features/admin/components/platform-state-strip";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import type { QueueItem, Status } from "./social-client";

export const STATUS_ORDER: readonly Status[] = [
  "queued",
  "processing",
  // Settled, and not published: the film is a draft in the account owner's TikTok inbox.
  // It sits beside the live states because it needs a person, not the publisher.
  "awaiting_creator",
  "published",
  "partial",
  "failed",
  // Last, because it is the state that needs no action: the row cannot publish and is kept for the record.
  // It is shown rather than hidden so a quiet queue can name the rows that are not waiting.
  "retired",
];

export const QA_CHECK_LABELS: Record<string, string> = {
  sourceVerified: "مراجعة المصدر",
  audioReviewed: "مراجعة الصوت",
  visualsReviewed: "مراجعة الصورة",
  captionsReviewed: "مراجعة الترجمة",
  rightsReviewed: "مراجعة الحقوق",
};
export const PLATFORM_LABELS: Record<string, string> = {
  youtube: "YouTube",
  facebook: "Facebook",
  facebook_reels: "Facebook Reels",
};
export const REMOTE_DELETE_PLATFORMS = new Set<string>(["facebook", "facebook_reels"]);

export function isVideoQueueItem(item: QueueItem) {
  const value = item.content_type.trim().toLowerCase();
  return value === "video" || value.endsWith("_video") || value === "video_generation";
}

export function recordValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function platformDelivery(item: QueueItem, platform: string): Record<string, unknown> | null {
  const results = item.metadata?.platformResults;
  if (Array.isArray(results)) {
    return recordValue(results.find(value => recordValue(value)?.platform === platform));
  }
  return recordValue(recordValue(results)?.[platform]);
}

export function platformDeletion(item: QueueItem, platform: string): Record<string, unknown> | null {
  return recordValue(recordValue(item.metadata?.platformDeletions)?.[platform]);
}

export function publishedPlatformUrl(item: QueueItem, platform: string): string | null {
  const delivery = platformDelivery(item, platform);
  if (typeof delivery?.url === "string" && /^https:\/\//i.test(delivery.url)) return delivery.url;
  const remoteId = typeof delivery?.remoteId === "string" ? delivery.remoteId : "";
  if (platform === "youtube" && /^[A-Za-z0-9_-]{11}$/.test(remoteId)) {
    return "https://www.youtube.com/watch?v=" + remoteId;
  }
  if ((platform === "facebook" || platform === "facebook_reels") && /^[0-9_]{8,128}$/.test(remoteId)) {
    return "https://www.facebook.com/" + remoteId;
  }
  return null;
}

export const STATUS_LABELS: Record<Status, string> = {
  queued: "في الانتظار",
  processing: "قيد المعالجة",
  awaiting_creator: "مسودة في انتظارك",
  published: "نُشر",
  partial: "نشر جزئي",
  failed: "فشل",
  retired: "مسحوب — وسائط مفقودة",
};
export const STATUS_CLASSES: Record<Status, string> = {
  queued: "border-sky-500/25 bg-sky-500/10 text-sky-300",
  processing: "border-amber-500/25 bg-amber-500/10 text-amber-300",
  awaiting_creator: "border-violet-500/25 bg-violet-500/10 text-violet-200",
  published: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  partial: "border-yellow-500/25 bg-yellow-500/10 text-yellow-300",
  failed: "border-red-500/25 bg-red-500/10 text-red-300",
  retired: "border-slate-500/25 bg-slate-500/10 text-slate-300",
};

export function facebookReelsDeferredUntil(item: QueueItem): string | null {
  const metadata = item.metadata ?? {};
  const deferredPlatforms = metadata.deferredPlatforms;
  const legacyCooldownMessage = /Facebook Reels publishing paused by provider cooldown until/i.test(item.error_message ?? "");
  const isDeferred =
    (Array.isArray(deferredPlatforms) && deferredPlatforms.includes("facebook_reels")) ||
    legacyCooldownMessage;
  if (!isDeferred) return null;

  const candidate = metadata.nextRetryAt ?? metadata.facebookReelsNextAllowedAt ?? item.scheduled_at;
  return typeof candidate === "string" && Number.isFinite(Date.parse(candidate)) ? candidate : null;
}

export function formatDeferredAt(value: string): string {
  return formatAdminDateTime(value, { locale: "ar-EG", ...({ dateStyle: "short", timeStyle: "short" }) });
}

/**
 * The row's real per-platform state, derived from the delivery ledger the
 * publisher writes, not from the row's single status word.
 */
export function platformStateEntries(item: QueueItem, deferredAt: string | null): PlatformStateEntry[] {
  const targets = Array.isArray(item.target_platforms) ? (item.target_platforms as readonly string[]) : [];
  return targets.map((platform) => {
    const label = PLATFORM_LABELS[platform] ?? platform;
    const delivery = platformDelivery(item, platform);
    const ok = delivery?.ok;
    const detail = typeof delivery?.error === "string" ? delivery.error : null;
    if (ok === true) {
      return {
        platform,
        label,
        state: "published" as const,
        detail: typeof delivery?.url === "string" ? delivery.url : null,
      };
    }
    if (ok === false) return { platform, label, state: "failed" as const, detail };
    if (platform === "facebook_reels" && deferredAt) {
      return {
        platform,
        label,
        state: "deferred" as const,
        detail: "مؤجل تلقائيًا حتى " + formatDeferredAt(deferredAt),
      };
    }
    if (item.status === "queued" || item.status === "processing") {
      return { platform, label, state: "pending" as const, detail: null };
    }
    return { platform, label, state: "not_attempted" as const, detail };
  });
}

export function failedPlatformsOf(item: QueueItem): string[] {
  return platformStateEntries(item, facebookReelsDeferredUntil(item))
    .filter(entry => entry.state === "failed")
    .map(entry => entry.platform);
}

export function youtubeInsightsSummary(item: QueueItem): string {
  const raw = item.metadata?.platformInsights;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return item.target_platforms.includes("youtube") && item.status === "published"
      ? "إحصاءات YouTube ستظهر بعد أول مزامنة"
      : "—";
  }
  const youtube = (raw as Record<string, unknown>).youtube;
  if (!youtube || typeof youtube !== "object" || Array.isArray(youtube)) {
    return item.target_platforms.includes("youtube") && item.status === "published"
      ? "إحصاءات YouTube ستظهر بعد أول مزامنة"
      : "—";
  }
  const stats = youtube as Record<string, unknown>;
  const count = (value: unknown) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0
      ? new Intl.NumberFormat("ar-EG").format(value)
      : null;
  const views = count(stats.views);
  const likes = count(stats.likes);
  const comments = count(stats.comments);
  if (views === null && likes === null && comments === null) return "لا توجد إحصاءات عامة متاحة";
  return [
    views === null ? null : views + " مشاهدة",
    likes === null ? null : likes + " إعجاب",
    comments === null ? null : comments + " تعليق",
  ].filter(Boolean).join(" · ");
}

export function facebookReelsInsightsSummary(item: QueueItem, permissionGranted: boolean): string {
  const raw = item.metadata?.platformInsights;
  const reels = raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>).facebookReels
    : null;
  if (!reels || typeof reels !== "object" || Array.isArray(reels)) {
    return item.target_platforms.includes("facebook_reels") && item.status === "published"
      ? permissionGranted ? "إحصاءات Reels تنتظر أول مزامنة" : "إحصاءات Reels تنتظر صلاحية read_insights"
      : "—";
  }
  const metrics = (reels as Record<string, unknown>).metrics;
  if (!metrics || typeof metrics !== "object" || Array.isArray(metrics)) return "لا توجد إحصاءات Reels متاحة";
  const values = metrics as Record<string, unknown>;
  const count = (value: unknown) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0
      ? new Intl.NumberFormat("ar-EG").format(value)
      : null;
  const plays = count(values.fb_reels_total_plays);
  const averageMs = typeof values.post_video_avg_time_watched === "number"
    ? values.post_video_avg_time_watched
    : null;
  const averageSeconds = averageMs !== null && Number.isFinite(averageMs) && averageMs >= 0
    ? (averageMs / 1000).toFixed(1) + " ث مشاهدة/متوسط"
    : null;
  const replays = count(values.fb_reels_replay_count);
  return [
    plays === null ? null : plays + " تشغيل Reels",
    averageSeconds,
    replays === null ? null : replays + " إعادة تشغيل",
  ].filter(Boolean).join(" · ") || "لا توجد إحصاءات Reels متاحة";
}
