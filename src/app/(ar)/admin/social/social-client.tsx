"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatAdminDate, formatAdminDateTime } from "@/features/admin/lib/format-date";
import { isFacebookQueryNoticeStale, stripFacebookQueryParams } from "@/features/social/services/facebook-status-notice";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { StatCard, StatGrid } from "@/features/admin/components/stat-card";
import { Button } from "@/components/ui/button";
import { PurgeGeneratedVideosControl } from "@/features/admin/components/purge-generated-videos-control";
import { ConnectionCard } from "@/features/admin/components/connection-card";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminTable } from "@/features/admin/components/ui/admin-table";
import { AdminPanelBoundary } from "@/features/admin/components/ui/admin-panel-boundary";
import { PlatformStateStrip, type PlatformStateEntry } from "@/features/admin/components/platform-state-strip";
import { DeletePostDialog, type DeleteOption } from "@/features/admin/components/delete-post-dialog";
import { redirectToAdminStepUp } from "@/features/admin/utils/step-up-client";
import type {
  SocialPublishQueueItem,
  SocialQueueStatus,
} from "@/features/social/services/social-publishing";
import { LOCAL_SOCIAL_QUEUE_DELETE_BATCH_LIMIT, canDeleteLocalSocialQueueItem, getManualReconciliationPlatforms } from "@/features/social/services/platform-availability";

type Status = SocialQueueStatus;
type QueueItem = SocialPublishQueueItem & {
  videoApproval?: {
    approved: boolean;
    reason: string | null;
    missingChecks: string[];
    approvalStatus: string | null;
  };
};
type QueueReadiness = { approvalPending: number; approvalPendingWithFile?: number; approvalPendingNoFile?: number; queuedEligible: number };
type Health = {
  youtubeConfigured: boolean;
  youtubeUploadReady: boolean;
  youtubeAuthBlocked: number;
  /** The stored grant carries youtube.force-ssl, so a published video can be deleted. */
  youtubeDeleteReady?: boolean;
  youtubeConnectionStatus?: "not_configured" | "not_tested" | "connected" | "public_data_only" | "reauthorization_required" | "permission_missing" | "channel_not_found" | "channel_selection_required" | "unavailable";
  youtubeReadSource?: "oauth" | "api_key" | null;
  youtubeChannelId?: string | null;
  youtubeChannelName?: string | null;
  youtubeLastCheckedAt?: string | null;
  youtubeConnectionMessage?: string;
  youtubeSubscribers?: number | null;
  youtubeTotalViews?: number | null;
  youtubeVideoCount?: number | null;
  facebookEnabled: boolean;
  facebookCredentialsConfigured: boolean;
  facebookEnvironmentTokenConfigured: boolean;
  facebookAuthBlocked: number;
  facebookConnectionStatus?: "connected" | "disabled" | "not_connected" | "reauthorization_required" | "permission_error" | "error";
  facebookPageName?: string | null;
  facebookTokenSource?: "database" | "environment" | "missing";
  facebookLastCheckedAt?: string | null;
  facebookTokenExpiresAt?: string | null;
  facebookConnectionMessage?: string;
  facebookInsightsPermissionGranted?: boolean;
  tiktokConnectionStatus?: "connected" | "degraded" | "not_configured" | "unknown";
  tiktokDisplayName?: string | null;
  tiktokOpenId?: string | null;
  tiktokConnectedAt?: string | null;
  tiktokLastVerifiedAt?: string | null;
  tiktokGrantedScopes?: string[];
  /** Linking and publishing are separate grants; the card must not conflate them. */
  tiktokPublishReady?: boolean;
  tiktokMissingPublishScopes?: string[];
  tiktokPublishMessage?: string | null;
  tiktokMissingScopes?: string[];
  tiktokConnectionMessage?: string | null;
};
type SocialView = "publishing" | "analytics" | "linking";
type PlatformFilter = "all" | "youtube" | "facebook" | "facebook_reels";
type PlatformStats = Record<
  string,
  { queued: number; published: number; failed: number }
>;
type SocialAnalytics = {
  platform: Record<string, { posts: number; views: number; likes: number; comments: number; shares: number }>;
  audience: {
    youtube: { status: string; channelName: string | null; subscribers: number | null; totalViews: number | null; videoCount: number | null; subscribersGained: number | null; subscribersLost: number | null; views28d: number | null; likes28d: number | null; comments28d: number | null; shares28d: number | null; watchMinutes28d: number | null };
    facebook: { status: string; pageName: string | null; followers: number | null; pageLikes: number | null };
  };
  posts: Array<{ id: string; title: string; contentType: string; platform: string; publishedAt: string; remoteId: string | null; url: string | null; views: number | null; likes: number | null; comments: number | null; shares: number | null; metricsCapturedAt: string | null; metricsStatus: string }>;
  capturedAt: string;
};
type AutomationStatus = {
  enabled: boolean;
  provider: string;
  trigger: string;
  approvalRequired: boolean;
  note: string;
};

const STATUS_ORDER: readonly Status[] = [
  "queued",
  "processing",
  "published",
  "partial",
  "failed",
];

const QA_CHECK_LABELS: Record<string, string> = {
  sourceVerified: "مراجعة المصدر",
  audioReviewed: "مراجعة الصوت",
  visualsReviewed: "مراجعة الصورة",
  captionsReviewed: "مراجعة الترجمة",
  rightsReviewed: "مراجعة الحقوق",
};
const PLATFORM_LABELS: Record<string, string> = {
  youtube: "YouTube",
  facebook: "Facebook",
  facebook_reels: "Facebook Reels",
};
const REMOTE_DELETE_PLATFORMS = new Set<string>(["facebook", "facebook_reels"]);

function isVideoQueueItem(item: QueueItem) {
  const value = item.content_type.trim().toLowerCase();
  return value === "video" || value.endsWith("_video") || value === "video_generation";
}

function recordValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function platformDelivery(item: QueueItem, platform: string): Record<string, unknown> | null {
  const results = item.metadata?.platformResults;
  if (Array.isArray(results)) {
    return recordValue(results.find(value => recordValue(value)?.platform === platform));
  }
  return recordValue(recordValue(results)?.[platform]);
}

function platformDeletion(item: QueueItem, platform: string): Record<string, unknown> | null {
  return recordValue(recordValue(item.metadata?.platformDeletions)?.[platform]);
}

function publishedPlatformUrl(item: QueueItem, platform: string): string | null {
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

const STATUS_LABELS: Record<Status, string> = {
  queued: "في الانتظار",
  processing: "قيد المعالجة",
  published: "نُشر",
  partial: "نشر جزئي",
  failed: "فشل",
};
const STATUS_CLASSES: Record<Status, string> = {
  queued: "border-sky-500/25 bg-sky-500/10 text-sky-300",
  processing: "border-amber-500/25 bg-amber-500/10 text-amber-300",
  published: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  partial: "border-yellow-500/25 bg-yellow-500/10 text-yellow-300",
  failed: "border-red-500/25 bg-red-500/10 text-red-300",
};

function facebookReelsDeferredUntil(item: QueueItem): string | null {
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

function formatDeferredAt(value: string): string {
  return formatAdminDateTime(value, { locale: "ar-EG", ...({ dateStyle: "short", timeStyle: "short" }) });
}

/**
 * The row's real per-platform state, derived from the delivery ledger the
 * publisher writes, not from the row's single status word.
 */
function platformStateEntries(item: QueueItem, deferredAt: string | null): PlatformStateEntry[] {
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

function failedPlatformsOf(item: QueueItem): string[] {
  return platformStateEntries(item, facebookReelsDeferredUntil(item))
    .filter(entry => entry.state === "failed")
    .map(entry => entry.platform);
}

function youtubeInsightsSummary(item: QueueItem): string {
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

function facebookReelsInsightsSummary(item: QueueItem, permissionGranted: boolean): string {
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

export default function AdminSocialClient({ canPublish, canReviewVideos = false }: { canPublish: boolean; canReviewVideos?: boolean }) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [health, setHealth] = useState<Health>({
    youtubeConfigured: false,
    youtubeUploadReady: false,
    youtubeAuthBlocked: 0,
    facebookEnabled: false,
    facebookCredentialsConfigured: false,
    facebookEnvironmentTokenConfigured: false,
    facebookAuthBlocked: 0,
  });
  const [platformStats, setPlatformStats] = useState<PlatformStats>({});
  const [socialAnalytics, setSocialAnalytics] = useState<SocialAnalytics | null>(null);
  const [automation, setAutomation] = useState<AutomationStatus>({
    enabled: true,
    provider: "GitHub Actions",
    trigger: "after_video_generation_or_manual",
    approvalRequired: false,
    note: "الفيديوهات العامة المؤهلة تنتقل للنشر تلقائيًا، وفيديوهات الأطفال تعتمد تلقائيًا بعد اجتياز فحوص الجودة الخمسة وفحص أمان الأطفال والتحقق من المصدر وبصمة الوسائط.",
  });
  const [oldestQueuedAt, setOldestQueuedAt] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | Status>("all");
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [readiness, setReadiness] = useState<QueueReadiness>({ approvalPending: 0, approvalPendingWithFile: 0, approvalPendingNoFile: 0, queuedEligible: 0 });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The status word Meta sent us back with. It describes one past attempt, so it is kept apart from
  // the live connection state and dropped as soon as the credential row says the connection is healthy.
  const [facebookQueryStatus, setFacebookQueryStatus] = useState<string | null>(null);
  const [facebookQueryMessage, setFacebookQueryMessage] = useState("");
  const [message, setMessage] = useState("");
  const [activeView, setActiveView] = useState<SocialView>("publishing");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/social");
      const payload = (await response.json().catch(() => ({}))) as {
        items?: QueueItem[];
        health?: Health;
        platformStats?: PlatformStats;
        socialAnalytics?: SocialAnalytics;
        automation?: AutomationStatus;
        oldestQueuedAt?: string | null;
        readiness?: QueueReadiness;
        error?: string;
      };
      if (!response.ok)
        throw new Error(payload.error || "تعذر تحميل طابور النشر.");
      setItems(Array.isArray(payload.items) ? payload.items : []);
      if (payload.health) setHealth(payload.health);
      setPlatformStats(payload.platformStats ?? {});
      setSocialAnalytics(payload.socialAnalytics ?? null);
      setAutomation(payload.automation ?? {
        enabled: false,
        provider: "GitHub Actions",
        trigger: "after_video_generation_or_manual",
        approvalRequired: false,
        note: "تعذر التحقق من حالة النشر؛ يظل النشر متوقفًا بأمان.",
      });
      setOldestQueuedAt(payload.oldestQueuedAt ?? null);
      setReadiness(payload.readiness ?? { approvalPending: 0, approvalPendingWithFile: 0, approvalPendingNoFile: 0, queuedEligible: 0 });
      setSelected([]);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "تعذر تحميل طابور النشر."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const youtubeStatus = query.get("youtube");
    if (youtubeStatus === "connected") {
      setMessage("تم ربط YouTube بصلاحيات القراءة والرفع وAnalytics. جارٍ تحديث حالة القناة.");
      void load();
    } else if (youtubeStatus) {
      const youtubeMessages: Record<string, string> = {
        configuration_missing: "إعداد Google OAuth غير مكتمل. تحقق من YOUTUBE_CLIENT_ID وYOUTUBE_CLIENT_SECRET.",
        redirect_uri_mismatch: "Google رفض عنوان الرجوع. في OAuth Client المستخدم في YOUTUBE_CLIENT_ID أضف هذين العنوانين حرفيًا إلى Authorized redirect URIs: https://zikr.mediaofficial.workers.dev/api/admin/social/youtube/callback وhttps://zqtssvlvmkzeeyqghqfk.supabase.co/auth/v1/callback. لا تضف /auth/callback بدلًا منهما.",
        permission_missing: "لم تُمنح صلاحية رفع الفيديو. أعد التفويض ووافق على قراءة القناة ورفع الفيديو وتقارير Analytics وصلاحية الحذف (youtube.force-ssl).",
        authorization_denied: "تم إلغاء تفويض YouTube. لم يتم تغيير اتصال النشر الحالي.",
        state_mismatch: "انتهت جلسة ربط YouTube لأسباب أمنية. ابدأ الربط من جديد.",
        admin_session_missing: "انتهت جلسة الإدارة أثناء الرجوع من Google. سجّل الدخول ثم أعد ربط YouTube.",
        missing_code: "لم يُرجع Google رمز التفويض المطلوب.",
        refresh_token_missing: "لم يُرجع Google Refresh Token جديدًا. أعد الربط مع الموافقة على Offline access.",
        channel_read_failed: "تم التفويض لكن تعذرت قراءة القناة المرتبطة بحساب Google.",
        channel_mismatch: "القناة التي تم تفويضها لا تطابق YOUTUBE_CHANNEL_ID المضبوط في ZIKR.",
        channel_selection_required: "حساب Google يدير أكثر من قناة. حدّد YOUTUBE_CHANNEL_ID للقناة المطلوبة ثم أعد الربط؛ لم يتم استبدال الاعتماد الحالي.",
        channel_lookup_incomplete: "لم تكتمل قراءة قائمة قنوات Google ضمن الحد الآمن للصفحات. لم يتم استبدال الاعتماد الحالي؛ أعد المحاولة أو تحقق من YOUTUBE_CHANNEL_ID.",
        oauth_failed: "فشل تفويض Google. تحقق من إعدادات OAuth Authorized redirect URI وحاول مرة أخرى.",
      };
      setError(youtubeMessages[youtubeStatus] || "تعذر إكمال ربط YouTube.");
    }

    const facebookStatus = query.get("facebook");
    if (!facebookStatus) return;
    if (facebookStatus === "connected") {
      const insights = query.get("insights");
      setMessage(insights === "missing"
        ? "تم تجديد اتصال Facebook للنشر، لكن read_insights لم تُمنح بعد؛ إحصاءات Reels ستظل معلّقة حتى اعتماد الصلاحية وإعادة الربط."
        : "تم تجديد اتصال Facebook بنجاح. سيستأنف النشر التلقائي، وأُعيدت العناصر المحجوبة إلى الطابور.");
      return;
    }
    const facebookMessages: Record<string, string> = {
      configuration_missing: "إعداد تطبيق Meta غير مكتمل. تحقق من FACEBOOK_APP_ID وFACEBOOK_APP_SECRET.",
      redirect_uri_mismatch: "عنوان العودة غير مسجل في إعدادات تطبيق Meta. أضف /api/admin/social/facebook/callback إلى Valid OAuth Redirect URIs.",
      permission_missing: "لم تُمنح صلاحيات النشر الأساسية لصفحة Facebook. وافق على pages_show_list وpages_read_engagement وpages_manage_posts ثم أعد الربط؛ read_insights اختيارية لإحصاءات Reels ولا توقف النشر.",
      authorization_denied: "تم إلغاء تفويض Facebook. لن يتم تشغيل النشر قبل ربط الصفحة.",
      state_mismatch: "انتهت جلسة الربط لأسباب أمنية. ابدأ الربط من جديد.",
      page_not_found: "الحساب الذي تم تفويضه لا يدير صفحة Facebook المحددة في إعدادات ZIKR.",
      page_selection_required: "Meta أعادت أكثر من صفحة يديرها الحساب؛ لم نختر صفحة تلقائيًا. اضبط FACEBOOK_PAGE_ID على معرّف صفحة Zikr الصحيح ثم أعد الربط.",
      page_lookup_incomplete: "لم تكتمل قراءة صفحات Facebook ضمن الحد الآمن للصفحات. لم يتم حفظ الاعتماد؛ أعد المحاولة أو تحقق من FACEBOOK_PAGE_ID.",
      page_validation_failed: "تعذر التحقق من صفحة Facebook المختارة. لم يتم حفظ الاعتماد.",
      reauthorization_required: "رفض Meta التوكن الحالي. اربط صفحة Facebook من جديد.",
      admin_session_missing: "انتهت جلسة الإدارة أثناء الرجوع من Facebook. سجّل الدخول وافتح مركز النشر مرة أخرى.",
      missing_code: "لم يُرجع Facebook رمز التفويض المطلوب. أعد الربط.",
      app_secret_invalid: "رفضت Meta السرّ الخاص بالتطبيق (App Secret): «Error validating client secret». السرّ المحفوظ في بيئة التشغيل لا يطابق التطبيق 4638497193056423. صحّح FACEBOOK_APP_SECRET على عامل zikr-admin ثم أعد الربط؛ لا علاقة للأمر بعنوان العودة أو بالصلاحيات.",
      oauth_failed: "فشل تفويض Facebook. تحقق من إعدادات تطبيق Meta وحاول مرة أخرى.",
    };
    const facebookNotice = facebookMessages[facebookStatus] || "تعذر استكمال ربط Facebook.";
    setFacebookQueryStatus(facebookStatus);
    setFacebookQueryMessage(facebookNotice);
    setError(facebookNotice);
    // One-shot status: remove it from the address so a refresh does not bring it back.
    window.history.replaceState(null, "", window.location.pathname + stripFacebookQueryParams(window.location.search) + window.location.hash);
  }, [load]);

  useEffect(() => {
    if (!facebookQueryStatus) return;
    if (!isFacebookQueryNoticeStale(facebookQueryStatus, health.facebookConnectionStatus)) return;
    setError(current => (current === facebookQueryMessage ? "" : current));
    setFacebookQueryStatus(null);
    setFacebookQueryMessage("");
  }, [facebookQueryStatus, facebookQueryMessage, health.facebookConnectionStatus]);

  const connectFacebook = useCallback(() => {
    // Full-page navigation is intentional because this API route starts the server-side OAuth redirect to Meta.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- OAuth must leave the current client route.
    window.location.href = "/api/admin/social/facebook/connect";
  }, []);

  const connectYouTube = useCallback(() => {
    // Full-page navigation is intentional because the server starts the Google OAuth consent flow.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- OAuth must leave the current client route.
    window.location.href = "/api/admin/social/youtube/connect";
  }, []);

  const connectTikTok = useCallback(() => {
    // TikTok's consent flow is the route the OAuth pair adds; until that code is
    // deployed the card says the account is not linked, which is the truth.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- OAuth must leave the current client route.
    window.location.href = "/api/admin/social/tiktok/connect";
  }, []);

  const disconnectTikTok = useCallback(async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disconnect_tiktok" }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        nextPath?: string;
        auditRecorded?: boolean;
        disconnected?: boolean;
      };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر فصل حساب TikTok.");
      setMessage("تم فصل حساب TikTok: أُزيل الاعتماد، والطابور وسجل المنشورات لم يتغيرا.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر فصل حساب TikTok.");
    } finally {
      setBusy(false);
    }
  }, [load]);

  const testFacebook = useCallback(async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_facebook" }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        health?: Health;
      };
      if (!response.ok) throw new Error(payload.error || "تعذر اختبار اتصال Facebook.");
      if (payload.health) setHealth(current => ({ ...current, ...payload.health }));
      const status = payload.health?.facebookConnectionStatus;
      if (status === "connected") {
        setMessage("اختبار Facebook ناجح. النشر التلقائي مفعّل.");
      } else {
        setError(payload.health?.facebookConnectionMessage || "لم يجتز اتصال Facebook الاختبار.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر اختبار اتصال Facebook.");
    } finally {
      setBusy(false);
    }
  }, []);

  const testYouTube = useCallback(async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_youtube" }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        auditRecorded?: boolean;
        health?: { status?: Health["youtubeConnectionStatus"]; readSource?: Health["youtubeReadSource"]; channelId?: string | null; channelName?: string | null; subscribers?: number | null; totalViews?: number | null; videoCount?: number | null; checkedAt?: string; message?: string };
      };
      if (!response.ok || !payload.health) throw new Error(payload.error || "تعذر اختبار اتصال YouTube.");
      setHealth(current => ({
        ...current,
        youtubeConnectionStatus: payload.health?.status,
        youtubeReadSource: payload.health?.readSource ?? null,
        youtubeChannelId: payload.health?.channelId ?? null,
        youtubeSubscribers: payload.health?.subscribers ?? null,
        youtubeTotalViews: payload.health?.totalViews ?? null,
        youtubeVideoCount: payload.health?.videoCount ?? null,
        youtubeChannelName: payload.health?.channelName ?? null,
        youtubeLastCheckedAt: payload.health?.checkedAt ?? null,
        youtubeConnectionMessage: payload.health?.message ?? "انتهى اختبار YouTube.",
      }));
      const auditWarning = payload.auditRecorded === false ? " تحذير: تعذر حفظ سجل التدقيق؛ لم يُعد تنفيذ الاختبار." : "";
      if (payload.health.status === "connected") setMessage("اختبار YouTube ناجح. تم التحقق من قناة النشر." + auditWarning);
      else if (payload.health.status === "public_data_only") setMessage((payload.health.message || "تمت قراءة بيانات القناة العامة.") + auditWarning);
      else setError((payload.health.message || "لم يجتز اتصال YouTube الاختبار.") + auditWarning);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر اختبار اتصال YouTube.");
    } finally {
      setBusy(false);
    }
  }, []);

  const adoptServerToken = useCallback(async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "adopt_server_facebook_token" }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        nextPath?: string;
        auditRecorded?: boolean;
        adopted?: boolean;
        pageName?: string;
        health?: Health;
      };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) {
        throw new Error(payload.error || "تعذر اعتماد توكن Facebook المحفوظ على الخادم.");
      }
      if (payload.health) {
        setHealth(current => ({ ...current, ...payload.health }));
      }
      const summary = [
        "تم التحقق من التوكن وحفظ اعتماد الصفحة " + (payload.pageName || "Facebook") + ".",
        "لم يتم استئناف أي عناصر محجوبة. راجعها ثم استخدم زر الاستئناف الصريح إذا رغبت؛ قد تُنشر تلقائيًا بعد إعادتها إلى الطابور.",
      ];
      setMessage(summary.join(" ") + (payload.auditRecorded === false ? " تحذير: تعذر حفظ سجل التدقيق؛ لا تعِد تنفيذ اعتماد التوكن." : ""));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر اعتماد توكن Facebook من إعدادات الخادم.");
    } finally {
      setBusy(false);
    }
  }, [load]);

  const releaseAuthBlockedQueue = useCallback(async (platform: "facebook" | "youtube" = "facebook") => {
    const platformLabel = platform === "youtube" ? "YouTube" : "Facebook";
    if (!window.confirm("سيتم إعادة العناصر المحجوبة المؤهلة على " + platformLabel + " ضمن نافذة النشر الحالية إلى الطابور. العناصر التاريخية الأقدم ستظل محجوبة. قد تُنشر العناصر المعادة تلقائيًا. هل تؤكد المتابعة؟")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "release_auth_blocked_queue", platform, confirmed: true }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        nextPath?: string;
        auditRecorded?: boolean;
        released?: number;
        queueUpdateFailed?: boolean;
        workerDispatched?: boolean;
      };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر استئناف العناصر المحجوبة.");
      const summary = [
        "تم تحرير " + (payload.released ?? 0) + " عنصرًا مؤهلًا على " + platformLabel + " بعد التحقق من صلاحية النشر. العناصر التاريخية الأقدم تظل محجوبة.",
        payload.queueUpdateFailed ? "تعذر تحديث بعض العناصر؛ راجع الطابور قبل أي محاولة أخرى." : "",
        (payload.released ?? 0) > 0 && !payload.workerDispatched ? "سيكمل الناشر المجدول المعالجة في دورته التالية." : "",
      ].filter(Boolean);
      setMessage(summary.join(" ") + (payload.auditRecorded === false ? " تحذير: تعذر حفظ سجل التدقيق؛ لا تعِد تنفيذ تحرير الطابور." : ""));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر استئناف العناصر المحجوبة.");
    } finally {
      setBusy(false);
    }
  }, [load]);

  const runWorker = useCallback(async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_worker" }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        nextPath?: string;
        auditRecorded?: boolean;
      };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok)
        throw new Error(payload.error || "تعذر تشغيل عامل النشر.");
      setMessage(
        "تم إرسال طلب تشغيل العامل إلى GitHub Actions. سيعالج العامل العناصر الجاهزة للنشر الآن." +
          (payload.auditRecorded === false ? " تحذير: تعذر حفظ سجل التدقيق؛ لا تعِد إرسال الطلب." : "")
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "تعذر تشغيل عامل النشر."
      );
    } finally {
      setBusy(false);
    }
  }, [load]);

  const queueOpenItems = useMemo(() => items.filter(item => item.status !== "published"), [items]);
  // The queue table needs three facts about a row in more than one cell: its normalised status,
  // the Reels deferral and whether the row can be selected. They are computed once here so the
  // cells cannot disagree about the same row.
  const queueRowFacts = (item: QueueItem) => {
    const status = STATUS_ORDER.includes(item.status as Status) ? (item.status as Status) : "failed";
    const deferredAt = facebookReelsDeferredUntil(item);
    const selectable =
      status === "failed" ||
      status === "partial" ||
      (status === "queued" && (!isVideoQueueItem(item) || item.videoApproval?.approved === true));
    return { status, deferredAt, selectable };
  };

  const filtered = useMemo(() => queueOpenItems.filter(item => {
    const matchesStatus = filter === "all" || item.status === filter;
    const matchesPlatform = platformFilter === "all" || item.target_platforms.includes(platformFilter);
    return matchesStatus && matchesPlatform;
  }), [filter, queueOpenItems, platformFilter]);
  const retryable = useMemo(() => items.filter(item => item.status === "failed" || item.status === "partial"), [items]);
  const localDeletable = useMemo(() => items.filter(canDeleteLocalSocialQueueItem), [items]);
  const selectedLocalDeletableCount = selected.filter(id => localDeletable.some(item => item.id === id)).length;
  const selectedRetryableCount = selected.filter(id => retryable.some(item => item.id === id)).length;
  const selectedManualReconciliationCount = items.filter(item =>
    selected.includes(item.id) && getManualReconciliationPlatforms(item.metadata).length > 0,
  ).length;
  const visibleSelectable = filtered.filter(item =>
    item.status === "failed" || item.status === "partial" ||
    (item.status === "queued" && (!isVideoQueueItem(item) || item.videoApproval?.approved === true))
  );
  const allVisibleRetryableSelected = visibleSelectable.length > 0 &&
    visibleSelectable.every(item => selected.includes(item.id));
  const selectedPublishNowCount = selected.filter(id =>
    visibleSelectable.some(item => item.id === id)
  ).length;
  const publishedVideos = items.filter(item => item.status === "published" && isVideoQueueItem(item));
  // A film that published to YouTube and never asked Facebook can be claimed from
  // here. The publisher refuses anything that already has a live Facebook result,
  // so the count only offers rows that are genuinely missing from the Page.
  const liveResult = (item: QueueItem, platform: string) => {
    const results = (item.metadata?.platformResults ?? {}) as Record<string, { ok?: boolean; remoteId?: string } | undefined>;
    const result = results[platform];
    return result?.ok === true && typeof result.remoteId === "string" && result.remoteId.trim().length > 0;
  };
  const claimableForFacebook = items.filter(item =>
    item.status === "published" &&
    isVideoQueueItem(item) &&
    liveResult(item, "youtube") &&
    !liveResult(item, "facebook") &&
    !liveResult(item, "facebook_reels")
  );
  const selectedClaimableCount = selected.filter(id => claimableForFacebook.some(item => item.id === id)).length;

  /**
   * The published log is the whole back catalogue, one full card each: at 142
   * entries it made this screen 38,500px tall at 1280 and 55,300 at 390, so the
   * log's own older entries were unreachable in practice.
   * The newest eight are what anyone comes here for; the rest stay one click
   * away, and the total count never leaves the header.
   */
  const PUBLISHED_LOG_PREVIEW = 8;
  const [showAllPublished, setShowAllPublished] = useState(false);
  const publishedNewestFirst = useMemo(
    () =>
      [...publishedVideos].sort(
        (a, b) =>
          new Date(b.published_at ?? b.created_at).getTime() -
          new Date(a.published_at ?? a.created_at).getTime(),
      ),
    [publishedVideos],
  );
  const publishedVisible = showAllPublished
    ? publishedNewestFirst
    : publishedNewestFirst.slice(0, PUBLISHED_LOG_PREVIEW);
  // Before the first queue response lands every count here is unknown, not zero.
  // A zero would read as "nothing is waiting" or "nothing was published", which
  // is the one thing this panel must never say while it does not know yet.
  const countOrPending = (value: number) =>
    loading ? "…" : value.toLocaleString("ar-EG-u-nu-latn");

  const claimFacebook = useCallback(async () => {
    const ids = selected.filter(id => claimableForFacebook.some(item => item.id === id));
    if (!ids.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "claim_facebook", ids }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        nextPath?: string;
        claimed?: Array<{ id: string; platform: string }>;
        refused?: Array<{ id: string; reason: string }>;
        failed?: Array<{ id: string }>;
        workerDispatched?: boolean;
        auditRecorded?: boolean;
      };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر إضافة المنشور إلى فيسبوك.");
      setMessage(
        "أُضيف " + (payload.claimed?.length ?? 0) + " منشورًا إلى فيسبوك" +
          (payload.workerDispatched ? " وبُدئ العامل فورًا" : " وسيُنشر في الدورة القادمة") +
          "." +
          ((payload.refused?.length ?? 0) > 0 ? " تُرك " + payload.refused!.length + " بلا تغيير لأن لها منشورًا على فيسبوك بالفعل أو لا تحقق الشرط." : "") +
          (payload.auditRecorded === false ? " تحذير: تعذر حفظ سجل التدقيق." : ""),
      );
      if (payload.refused?.length) setError(payload.refused.map(entry => entry.id + ": " + entry.reason).join("\n"));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إضافة المنشور إلى فيسبوك.");
    } finally {
      setBusy(false);
    }
  }, [claimableForFacebook, load, selected]);

  const runAction = useCallback(
    async (action: "retry" | "retry_all_failed" | "delete" | "delete_failed" | "publish_now") => {
      // The owner wants a clear result instead of a dead button: when nothing is
      // safe to delete, say so explicitly (owner screenshot 47290609).
      if (action === "delete_failed" && localDeletable.length === 0) {
        setError("");
        setMessage("لا توجد سجلات فشل آمنة للحذف الآن (0 من 0). أي سجل جزئي، أو يحمل نتيجة منصة، أو بلا بيانات منصة كاملة يبقى محفوظًا لحماية النشر.");
        return;
      }
      let confirmedNoRemotePublication = false;
      if (action === "retry" && selectedManualReconciliationCount > 0) {
        const confirmation = `تحذير: نتيجة النشر غير مؤكدة في ${selectedManualReconciliationCount} عنصر. افتح Facebook/YouTube وتأكد يدويًا من عدم وجود المنشور قبل المتابعة؛ إعادة المحاولة دون هذا التحقق قد تنشئ منشورًا مكررًا. هل تؤكد أنك تحققت من عدم النشر؟`;
        if (!window.confirm(confirmation)) return;
        confirmedNoRemotePublication = true;
      }
      if (action !== "retry") {
        const confirmation = action === "publish_now"
          ? "سيتم إرسال العناصر المؤهلة للنشر فورًا. الفيديو غير المعتمد سيظل محجوبًا ولن يتم تجاوز فحص الجودة."
          : action === "retry_all_failed"
            ? `ستتم إعادة محاولة ${retryable.length} عنصرًا فاشلًا/جزئيًا ظاهرًا فقط. العناصر التي تتطلب مراجعة يدوية لنتيجة النشر سيتم تجاوزها.`
            : action === "delete_failed"
              ? `سيتم حذف ${Math.min(localDeletable.length, LOCAL_SOCIAL_QUEUE_DELETE_BATCH_LIMIT)} من ${localDeletable.length} سجل فشل آمن ظاهر فقط. لن يُحذف أي سجل جزئي أو يحمل نتيجة منصة ناجحة أو غير مؤكدة.`
              : `سيتم حذف ${selectedLocalDeletableCount} سجل فشل آمن من المحدد فقط. ستظل السجلات الجزئية والناجحة والملتبسة محفوظة.`;
        if (!window.confirm(confirmation)) return;
        if (action === "delete" || action === "delete_failed") confirmedNoRemotePublication = true;
      }
      const ids = action === "retry_all_failed"
        ? retryable.map(item => item.id)
        : action === "delete_failed"
          ? localDeletable.slice(0, LOCAL_SOCIAL_QUEUE_DELETE_BATCH_LIMIT).map(item => item.id)
          : selected;
      if (["retry", "retry_all_failed", "delete", "delete_failed"].includes(action) && ids.length === 0) {
        setError("حدد عملية فاشلة أو نشرًا جزئيًا أولًا.");
        return;
      }
      if (action === "publish_now" && selectedPublishNowCount === 0) {
        setError("حدد عناصر جاهزة للنشر الفوري أولًا. الفيديوهات التي لم تجتز فحوص الجودة تظهر مع سبب الإيقاف الآلي.");
        return;
      }
      setBusy(true);
      setError("");
      setMessage("");
      try {
        const response = await fetch("/api/admin/social", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ids, confirmedNoRemotePublication }),
        });
        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          nextPath?: string;
          auditRecorded?: boolean;
          workerDispatched?: boolean;
          workerDispatchFailed?: boolean;
          workerDispatchError?: string | null;
          queueUpdateFailed?: boolean;
          affected?: number;
          preserved?: number;
          stale?: number;
          uncertain?: number;
          staleSkipped?: number;
          manualReconciliationSkipped?: number;
          blocked?: Array<{ id: string; title?: string | null; reason: string }>;
        };
        if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
        if (payload.queueUpdateFailed) {
          throw new Error("تعذر تأكيد تحديث الطابور؛ حدّث الحالة قبل أي محاولة أخرى ولا تكرر الإجراء قبل مراجعة الحالة.");
        }
        if (!response.ok) throw new Error(payload.error || "تعذر تنفيذ الإجراء.");
        const auditWarning = payload.auditRecorded === false ? " تحذير: تم تنفيذ الإجراء لكن تعذر حفظ سجل التدقيق؛ لا تعِد تنفيذه." : "";
        const dispatchWarning = payload.workerDispatchFailed
          ? " تم حفظ العناصر في الطابور لكن تعذر تشغيل العامل فورًا" +
            (payload.workerDispatchError ? ` (السبب: ${payload.workerDispatchError})` : "") +
            "؛ تحقّق من تفعيل الناشر المجدول قبل إعادة المحاولة. لا تعِد تنفيذ الإجراء."
          : "";
        if (action === "publish_now") {
          setMessage(
            `تم تجهيز ${payload.affected ?? 0} عنصرًا في طابور النشر.` +
              ((payload.affected ?? 0) > 0 && payload.workerDispatched === true ? " تم إرسال طلب التشغيل الفوري." : "") +
              ((payload.manualReconciliationSkipped ?? 0) > 0
                ? ` تم تجاوز ${payload.manualReconciliationSkipped} عنصر يتطلب مراجعة يدوية لنتيجة النشر.`
                : "") + dispatchWarning + auditWarning,
          );
          if (payload.blocked?.length) {
            setError(payload.blocked.map(item => `${item.title || item.id}: ${item.reason}`).join("\n"));
          }
        } else if (action === "delete" || action === "delete_failed") {
          const preserved = payload.preserved ?? 0;
          const stale = payload.stale ?? 0;
          const uncertain = payload.uncertain ?? 0;
          setMessage(
            `حُذف ${payload.affected ?? 0} سجل محلي آمن. تم الاحتفاظ بـ${preserved} سجل بسبب نتيجة ناجحة أو جزئية أو غير مؤكدة.` +
              (stale > 0 ? ` تم تجاوز ${stale} سجل تغيّر قبل تنفيذ الحذف.` : "") +
              (uncertain > 0 ? ` تعذر تأكيد نتيجة ${uncertain} عملية؛ حدّث الطابور قبل أي محاولة أخرى.` : "") + auditWarning,
          );
          if (payload.blocked?.length) {
            setError(payload.blocked.map(item => `${item.title || item.id}: ${item.reason}`).join("\n"));
          }
        } else {
          const skipped = payload.manualReconciliationSkipped ?? 0;
          const staleSkipped = payload.staleSkipped ?? 0;
          setMessage(
            `تم تنفيذ الإجراء على ${payload.affected ?? 0} عنصر ظاهر.` +
              (skipped > 0 ? ` تم تجاوز ${skipped} عنصر يتطلب مراجعة يدوية لنتيجة النشر.` : "") +
              (staleSkipped > 0 ? ` تم تجاوز ${staleSkipped} سجل تغيّر أثناء العملية.` : "") + dispatchWarning + auditWarning,
          );
        }
        await load();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "تعذر تنفيذ الإجراء.");
      } finally {
        setBusy(false);
      }
    },
    [load, localDeletable, retryable, selected, selectedLocalDeletableCount, selectedManualReconciliationCount, selectedPublishNowCount]
  );

  const deletePublished = useCallback(async (ids: string[], platforms?: string[], confirmedInDialog = false) => {
    if (!ids.length) {
      setError("حدد فيديو منشورًا أولًا.");
      return;
    }
    const requestedPlatforms = platforms?.length ? platforms : [...remoteDeletePlatforms];
    if (requestedPlatforms.some(platform => !remoteDeletePlatforms.has(platform))) {
      setError("حذف منشور YouTube يحتاج صلاحية youtube.force-ssl في الاعتماد المحفوظ؛ أعد ربط YouTube بالموافقة على صلاحية الحذف ثم أعد المحاولة.");
      return;
    }
    const targetText = requestedPlatforms.map(value => PLATFORM_LABELS[value] ?? value).join(" و");
    const confirmation = `تأكيد الحذف النهائي من ${targetText}؟

سيتم حذف المنشور الفعلي من Facebook/Facebook Reels فقط. لن يتم إرسال طلب حذف إلى YouTube لأن تكامل OAuth الحالي لا يمنح صلاحية الحذف. ستظل نسخة الفيديو داخل ZIKR وسجل النشر والتدقيق محفوظة.`;
    if (!confirmedInDialog && !window.confirm(confirmation)) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_published", ids, platforms: requestedPlatforms, confirmed: true }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        nextPath?: string;
        auditRecorded?: boolean;
        deleted?: number;
        failed?: number;
        missingRemoteId?: number;
        inProgress?: number;
        staleSkipped?: number;
        results?: Array<{ id: string; title: string; platform: string; status: string; error?: string }>;
      };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر حذف المنشور من المنصة.");
      setMessage(`تم حذف ${payload.deleted ?? 0} منشورًا فعليًا من ${requestedPlatforms.map(value => PLATFORM_LABELS[value] ?? value).join(" و")}. الفشل الخارجي: ${payload.failed ?? 0}، قيد التنفيذ: ${payload.inProgress ?? 0}، تغيّرت سجلاتها أثناء الفحص: ${payload.staleSkipped ?? 0}، ومعرّفات غير محفوظة: ${payload.missingRemoteId ?? 0}. نسخة الفيديو داخل ZIKR محفوظة.` + (payload.auditRecorded === false ? " تحذير: تعذر حفظ سجل التدقيق؛ لا تعِد طلب الحذف." : ""));
      const issues = (payload.results ?? []).filter(result =>
        result.status === "failed" || result.status === "missing_remote_id" || result.status === "in_progress" || result.status === "stale"
      );
      if (issues.length) {
        setError(issues.map(result => `${result.title} — ${PLATFORM_LABELS[result.platform] ?? result.platform}: ${result.error || "معرّف المنشور غير متاح."}`).join("\n"));
      }
      setSelected([]);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر حذف المنشور من المنصة.");
    } finally {
      setBusy(false);
    }
  }, [load]);

  const [deleteTarget, setDeleteTarget] = useState<QueueItem | null>(null);
  const [deleteScope, setDeleteScope] = useState<string[] | null>(null);
  const [deleteDialogError, setDeleteDialogError] = useState("");

  const closeDelete = useCallback(() => {
    setDeleteTarget(null);
    setDeleteScope(null);
    setDeleteDialogError("");
  }, []);

  const openDelete = useCallback((item: QueueItem, scope?: string[]) => {
    setDeleteDialogError("");
    setDeleteScope(scope ?? null);
    setDeleteTarget(item);
  }, []);

  const deleteOptionsFor = useCallback((item: QueueItem, scope: string[] | null): DeleteOption[] => {
    const entries = platformStateEntries(item, facebookReelsDeferredUntil(item));
    const publishedPlatforms = entries
      .filter(entry => entry.state === "published")
      .filter(entry => !scope || scope.includes(entry.platform))
      .map(entry => entry.platform);
    const deletable = publishedPlatforms.filter(platform => remoteDeletePlatforms.has(platform));
    const blocked = publishedPlatforms.filter(platform => !remoteDeletePlatforms.has(platform));
    const options: DeleteOption[] = [];

    if (publishedPlatforms.length) {
      const deletableText = deletable.map(platform => PLATFORM_LABELS[platform] ?? platform).join(" و");
      options.push({
        id: "platform",
        actionLabel: deletable.length ? "احذف منشور " + deletableText : "حذف المنشور غير متاح",
        heading: "حذف المنشور من المنصة",
        effect: deletable.length
          ? "يُحذف المنشور من " + deletableText + " على المنصة نفسها، ولا يبقى منه شيء هناك."
          : "لا توجد منصة في هذا الصف يمكن حذف منشورها من هنا.",
        remains: "نسخة ZIKR من الفيديو وسجل النشر وسجل التدقيق تبقى محفوظة.",
        disabled: deletable.length === 0,
        disabledReason: blocked.length
          ? blocked
              .map(platform =>
                platform === "youtube"
                  ? "حذف فيديو YouTube يحتاج صلاحية youtube.force-ssl، ومسار OAuth المعتمد لا يمنحها؛ لا نعرض زرًا سيفشل."
                  : platform === "tiktok"
                    ? "حذف منشور TikTok يحتاج صلاحية video.delete من TikTok، ولم تُطلب بعد."
                    : "الحذف من " + (PLATFORM_LABELS[platform] ?? platform) + " غير متاح عبر واجهة المنصة.",
              )
              .join(" ")
          : undefined,
      });
    }

    if (isVideoQueueItem(item) && item.video_url) {
      options.push({
        id: "asset",
        actionLabel: "افتح طلب الفيديو لحذف الأصل",
        heading: "حذف أصل الفيديو من Cloudinary",
        effect:
          "يُحذف ملف الفيديو المولّد من Cloudinary نهائيًا. الحذف ينفّذ من صفحة طلبات الفيديو، لأنها تحمل نسخة الطلب الحالية وتفصل ارتباطاته قبل الحذف.",
        remains: "المنشور على المنصة، إن وُجد، يبقى ظاهرًا هناك حتى تحذفه من المنصة.",
      });
    }

    if (canDeleteLocalSocialQueueItem(item)) {
      options.push({
        id: "local",
        actionLabel: "احذف سجل الطابور",
        heading: "حذف سجل الطابور المحلي",
        effect: "يزيل صف الطابور المحلي فقط من هذه الصفحة.",
        remains: "لا يمس المنشور على المنصة، ولا ملف Cloudinary، ولا سجل التدقيق.",
      });
    }

    return options;
  }, []);

  const retryRowPlatforms = useCallback(async (item: QueueItem) => {
    const platforms = failedPlatformsOf(item);
    if (!platforms.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry", ids: [item.id], platforms }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        nextPath?: string;
        affected?: number;
        manualReconciliationSkipped?: number;
        blocked?: Array<{ id: string; title?: string | null; reason: string }>;
        workerDispatchFailed?: boolean;
        auditRecorded?: boolean;
      };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر إعادة المحاولة على المنصة.");
      setMessage(
        "أُعيدت محاولة " +
          (payload.affected ?? 0) +
          " عنصرًا على " +
          platforms.map(platform => PLATFORM_LABELS[platform] ?? platform).join(" و") +
          "." +
          ((payload.manualReconciliationSkipped ?? 0) > 0
            ? " تم تجاوز " + payload.manualReconciliationSkipped + " عنصرًا يحتاج تأكيدًا يدويًا بعدم وجود منشور مكرر."
            : ""),
      );
      if (payload.blocked?.length) {
        setError(payload.blocked.map(entry => (entry.title || entry.id) + ": " + entry.reason).join("\n"));
      }
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إعادة المحاولة على المنصة.");
    } finally {
      setBusy(false);
    }
  }, [load]);

  const handleDeleteOption = useCallback(async (option: DeleteOption) => {
    const item = deleteTarget;
    if (!item) return;
    setDeleteDialogError("");
    if (option.id === "platform") {
      const platforms = platformStateEntries(item, facebookReelsDeferredUntil(item))
        .filter(entry => entry.state === "published")
        .filter(entry => !deleteScope || deleteScope.includes(entry.platform))
        .filter(entry => remoteDeletePlatforms.has(entry.platform))
        .map(entry => entry.platform);
      closeDelete();
      await deletePublished([item.id], platforms, true);
      return;
    }
    if (option.id === "asset") {
      closeDelete();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the asset delete lives on the video request page, which owns the request's current version and its links
      window.location.href = "/admin/video/requests";
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", ids: [item.id], confirmedNoRemotePublication: true }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        nextPath?: string;
        affected?: number;
        preserved?: number;
        blocked?: Array<{ id: string; title?: string | null; reason: string }>;
      };
      if (payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر حذف سجل الطابور.");
      closeDelete();
      setMessage(
        "حُذف " + (payload.affected ?? 0) + " سجل طابور محلي. تم الاحتفاظ بـ" + (payload.preserved ?? 0) + " سجل يحمل نتيجة منصة أو نتيجة غير مؤكدة.",
      );
      if (payload.blocked?.length) {
        setError(payload.blocked.map(entry => (entry.title || entry.id) + ": " + entry.reason).join("\n"));
      }
      await load();
    } catch (cause) {
      setDeleteDialogError(cause instanceof Error ? cause.message : "تعذر حذف سجل الطابور.");
    } finally {
      setBusy(false);
    }
  }, [closeDelete, deletePublished, deleteScope, deleteTarget, load]);

  function toggleVisibleRetryable() {
    const ids = visibleSelectable.map(item => item.id);
    setSelected(current =>
      allVisibleRetryableSelected
        ? current.filter(id => !ids.includes(id))
        : [...new Set([...current, ...ids])]
    );
  }

  // Plain value, not a memo: the React Compiler cannot preserve this one and the
  // set is three items. YouTube joins it only when the stored grant proves the
  // delete scope.
  const remoteDeletePlatforms = new Set<string>(REMOTE_DELETE_PLATFORMS);
  if (health.youtubeDeleteReady) remoteDeletePlatforms.add("youtube");

  const tiktokLinked =
    health.tiktokConnectionStatus === "connected" || health.tiktokConnectionStatus === "degraded";
  const lastTikTokPost = useMemo(() => {
    // The queue's own type only names the platforms the publisher can deliver,
    // so this reads the stored list as strings: the day a TikTok adapter starts
    // writing tiktok targets, the card picks the last post up without a change.
    const published = items.filter(
      item =>
        item.status === "published" &&
        Array.isArray(item.target_platforms) &&
        (item.target_platforms as readonly string[]).includes("tiktok"),
    );
    return published.length ? published[0].title : null;
  }, [items]);

  return (
    <Container className="space-y-6 py-10 text-right">
      <section className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="mb-1 text-xs font-semibold tracking-wide text-brand-gold/60">النشر الاجتماعي</p>
            <h1 className="text-2xl font-bold text-brand-gold sm:text-3xl">مركز النشر</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-brand-cream/60">
              مكان واحد لحالة الاتصال، ومتابعة العناصر، ومعالجة الأعطال دون تكرار المنشورات الناجحة.
            </p>
          </div>
          {/* Connection actions live on the connection cards below, next to the state
              they change. This row is navigation and page-level actions only, so the
              same button never appears twice with two different labels. */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {canReviewVideos && (
              <>
                <Link
                  href="/admin/video/review"
                  className="inline-flex items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-sm font-semibold text-brand-cream/60 hover:bg-amber-400/15"
                >
                  مراجعة الفيديوهات الجاهزة للاعتماد ({countOrPending(readiness.approvalPendingWithFile ?? readiness.approvalPending)})
                </Link>
                <Link
                  href="/admin/video/requests"
                  className="inline-flex items-center justify-center rounded-xl border border-brand-gold/20 px-3 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/10"
                >
                  كل طلبات الفيديو
                </Link>
              </>
            )}
            <Link
              href="/admin/social/written-studio"
              className="inline-flex items-center justify-center rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-3 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/15"
            >
              مصنع المنشورات المكتوبة ({countOrPending(items.filter(item => item.content_type === "written_post" && item.status !== "published").length)})
            </Link>
            <Button variant="outline" disabled={busy || loading} onClick={() => void load()}>
              تحديث البيانات
            </Button>
            <Button disabled={busy} onClick={() => void runWorker()}>
              تشغيل العامل الآن
            </Button>
          </div>
        </div>
        <div className="rounded-2xl border border-brand-gold/15 bg-black/15 p-3 sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-brand-cream">حالة النشر التلقائي</p>
              <p className={`mt-1 text-sm font-semibold ${automation.enabled ? "text-emerald-300" : "text-amber-300"}`}>
                {automation.enabled ? "مفعّل" : "متوقف بأمان"}
              </p>
              <p className="mt-1 text-xs leading-5 text-brand-cream/55">
                {automation.note}
              </p>
            </div>
            <span className="inline-flex w-fit items-center rounded-full border border-brand-gold/15 px-3 py-1 text-xs text-brand-gold/80">
              {automation.enabled ? "بعد توليد الفيديو أو تشغيل يدوي — بموافقة الجودة" : "النشر متوقف"}
            </span>
          </div>
        </div>
        {/* Three counts that all open the publishing view. They were three
            hand-drawn buttons with three different tints, which is the same
            number wearing three treatments: the shared StatCard draws them, and
            the wrapper keeps the whole tile clickable without inventing markup. */}
        <StatGrid>
          {[
            {
              key: "eligible",
              label: "جاهز أو قابل للمحاولة",
              value: readiness.queuedEligible,
              note: "الطابور الذي يمكن للعامل معالجته",
              tone: "info" as const,
            },
            {
              key: "pending",
              label: "موقوف — فحوص الجودة الآلية غير مكتملة",
              value: readiness.approvalPending,
              note:
                "فحوص الجودة الآلية الخمسة وسلامة محتوى الأطفال وبيانات السلسلة" +
                ((readiness.approvalPendingNoFile ?? 0) > 0
                  ? " · منها " + readiness.approvalPendingNoFile + " بدون ملف فيديو (لا يمكن مراجعتها أو اعتمادها)"
                  : ""),
              tone: "warning" as const,
            },
            {
              key: "published",
              label: "فيديوهات منشورة",
              value: publishedVideos.length,
              note: "سجل المنشورات والإزالة الفعلية",
              tone: "positive" as const,
            },
          ].map((tile) => (
            <div
              key={tile.key}
              role="button"
              tabIndex={0}
              onClick={() => setActiveView("publishing")}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setActiveView("publishing");
                }
              }}
              className="cursor-pointer rounded-2xl text-right focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold/60"
            >
              <StatCard
                label={tile.label}
                value={tile.value}
                displayValue={countOrPending(tile.value)}
                note={tile.note}
                tone={tile.tone}
              />
            </div>
          ))}
        </StatGrid>
      </section>
      <PurgeGeneratedVideosControl onCompleted={load} />
      <div
        role="tablist"
        aria-label="أقسام مركز النشر"
        className="grid grid-cols-3 gap-2 rounded-2xl border border-brand-gold/10 bg-black/20 p-1.5"
      >
        {([
          ["publishing", "النشر"],
          ["analytics", "التحليلات"],
          ["linking", "الربط"],
        ] as const).map(([view, label]) => (
          <button
            key={view}
            type="button"
            role="tab"
            aria-selected={activeView === view}
            onClick={() => setActiveView(view)}
            className={`rounded-xl px-3 py-3 text-sm font-semibold transition ${activeView === view ? "bg-brand-gold text-brand-emeraldDeep" : "text-brand-cream/60 hover:bg-white/5"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm leading-6 text-brand-cream/60"
        >
          {error}
        </div>
      )}
      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm leading-6 text-brand-cream/60"
        >
          {message}
        </div>
      )}

      {activeView === "linking" && (
        <>
      <section className="grid gap-3 md:grid-cols-3">
        <ConnectionCard
          platform="YouTube"
          platformNote="الرفع والتقارير"
          state={
            health.youtubeConnectionStatus === "connected"
              ? health.youtubeUploadReady
                ? "connected"
                : "degraded"
              : health.youtubeConnectionStatus === "public_data_only"
                ? "degraded"
                : health.youtubeConnectionStatus === "reauthorization_required" ||
                    health.youtubeConnectionStatus === "permission_missing" ||
                    health.youtubeConnectionStatus === "channel_not_found" ||
                    health.youtubeConnectionStatus === "channel_selection_required"
                  ? "action_required"
                  : health.youtubeConfigured
                    ? "unknown"
                    : "not_configured"
          }
          stateLabel={
            health.youtubeConnectionStatus === "connected"
              ? "متصل"
              : health.youtubeConnectionStatus === "public_data_only"
                ? "قراءة عامة فقط"
                : health.youtubeConnectionStatus === "reauthorization_required"
                  ? "يحتاج إعادة تفويض"
                  : health.youtubeConnectionStatus === "permission_missing"
                    ? "صلاحية قراءة القناة ناقصة"
                    : health.youtubeConnectionStatus === "channel_selection_required"
                      ? "اختيار القناة مطلوب"
                      : health.youtubeConnectionStatus === "channel_not_found"
                        ? "القناة المحددة غير موجودة"
                        : health.youtubeConfigured
                          ? "لم يُختبر الاتصال"
                          : "غير مضبوط"
          }
          identity={health.youtubeChannelName || (health.youtubeConfigured ? "قناة YouTube — يلزم الاختبار" : "بيانات YouTube غير مكتملة")}
          identityNote={health.youtubeChannelId ? "معرّف القناة: " + health.youtubeChannelId : undefined}
          message={[
            health.youtubeConnectionMessage,
            health.youtubeConnectionStatus === "connected" && !health.youtubeUploadReady
              ? "قراءة القناة متاحة، لكن صلاحية الرفع أو إعداد النشر غير مكتمل. أعد ربط YouTube أو راجع إعداد النشر قبل تحرير العناصر المحجوبة."
              : null,
            "مصدر البيانات: " +
              (health.youtubeReadSource === "oauth"
                ? "اتصال OAuth موثّق"
                : health.youtubeReadSource === "api_key"
                  ? "بيانات عامة عبر API"
                  : "غير متاح") +
              " · آخر تحقق: " +
              (health.youtubeLastCheckedAt
                ? formatAdminDateTime(health.youtubeLastCheckedAt, { locale: "ar-EG", ...({ dateStyle: "medium", timeStyle: "short" }) })
                : "لم يتم بعد") +
              " · الرفع التلقائي: " +
              (health.youtubeUploadReady ? "جاهز" : "غير جاهز"),
          ]
            .filter(Boolean)
            .join(" · ")}
          facts={[
            { label: "المشتركون", value: health.youtubeSubscribers?.toLocaleString("ar-EG") ?? "غير متاح" },
            { label: "المشاهدات", value: health.youtubeTotalViews?.toLocaleString("ar-EG") ?? "غير متاح" },
            { label: "الفيديوهات", value: health.youtubeVideoCount?.toLocaleString("ar-EG") ?? "غير متاح" },
          ]}
          grants="الربط يمنح أربع صلاحيات: رفع الفيديو، وقراءة القناة، وقراءة التقارير، وحذف الفيديو عند الحاجة. صلاحية الحذف (youtube.force-ssl) مطلوبة صراحةً لأنك طلبت التحكم فيما نُشر؛ بدونها لا يظهر زر الحذف. إعادة الربط تستبدل التوكن ولا تستأنف العناصر المحجوبة من تلقاء نفسها."
          actions={
            <>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void connectYouTube()}>
                {health.youtubeConfigured ? "إعادة تفويض YouTube للرفع والتحليلات" : "ربط YouTube للنشر والإحصاءات"}
              </Button>
              <Button variant="outline" size="sm" disabled={busy || !health.youtubeConfigured} onClick={() => void testYouTube()}>
                اختبار اتصال YouTube
              </Button>
            </>
          }
        />
        <ConnectionCard
          platform="Facebook"
          platformNote="الصفحة وReels"
          state={
            health.facebookConnectionStatus === "connected"
              ? health.facebookEnabled
                ? "connected"
                : "degraded"
              : health.facebookConnectionStatus === "reauthorization_required" ||
                  health.facebookConnectionStatus === "permission_error" ||
                  health.facebookConnectionStatus === "error"
                ? "action_required"
                : health.facebookCredentialsConfigured
                  ? "unknown"
                  : "not_configured"
          }
          stateLabel={
            health.facebookConnectionStatus === "reauthorization_required"
              ? "التوكن منتهي أو مرفوض"
              : health.facebookConnectionStatus === "permission_error"
                ? "الاتصال موجود لكن الصلاحيات ناقصة"
                : health.facebookConnectionStatus === "error"
                  ? "تعذر التحقق من الاتصال"
                  : health.facebookConnectionStatus === "connected" && health.facebookEnabled
                    ? "متصل — النشر التلقائي مفعّل"
                    : health.facebookConnectionStatus === "disabled"
                      ? "تم التحقق من الصفحة، لكن النشر معطّل"
                      : !health.facebookCredentialsConfigured
                        ? "الصفحة غير مربوطة"
                        : !health.facebookEnabled
                          ? "بحاجة إلى إكمال الربط لتفعيل النشر"
                          : "جارٍ التحقق من الاتصال"
          }
          identity={health.facebookPageName || (health.facebookCredentialsConfigured ? "صفحة Facebook — بلا اسم مقروء" : "لا توجد صفحة مربوطة")}
          identityNote={
            health.facebookTokenSource === "database"
              ? "التوكن محفوظ في قاعدة البيانات"
              : health.facebookTokenSource === "environment"
                ? "التوكن قادم من متغيرات البيئة"
                : health.facebookTokenSource === "missing"
                  ? "لا يوجد توكن محفوظ"
                  : undefined
          }
          message={[
            health.facebookConnectionMessage,
            "إحصاءات Reels: " +
              (health.facebookInsightsPermissionGranted
                ? "صلاحية read_insights متاحة."
                : "تحتاج read_insights من Meta ثم إعادة ربط الصفحة؛ النشر الحالي لا يتأثر."),
            health.facebookLastCheckedAt
              ? "آخر تحقق: " + formatAdminDateTime(health.facebookLastCheckedAt, { locale: "ar-EG", ...({ dateStyle: "medium", timeStyle: "short" }) })
              : "لم يتم التحقق بعد.",
          ]
            .filter(Boolean)
            .join(" · ")}
          facts={[
            { label: "المتابعون", value: socialAnalytics?.audience.facebook.followers?.toLocaleString("ar-EG") ?? "غير متاح" },
            { label: "إعجابات الصفحة", value: socialAnalytics?.audience.facebook.pageLikes?.toLocaleString("ar-EG") ?? "غير متاح" },
          ]}
          grants="الربط يمنح نشر المنشورات وReels على الصفحة، وقراءة إحصاءاتها عند توفر read_insights. الربط يتطلب صلاحية social.publish وتأكيدًا ثانيًا (MFA)."
          actions={
            <>
              <Button variant="outline" size="sm" disabled={busy || !canPublish} onClick={() => void connectFacebook()}>
                {health.facebookCredentialsConfigured ? "تجديد الاتصال" : "ربط صفحة Facebook"}
              </Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void testFacebook()}>
                اختبار الاتصال
              </Button>
              {health.facebookEnvironmentTokenConfigured && (
                <Button variant="outline" size="sm" disabled={busy || !canPublish} onClick={() => void adoptServerToken()}>
                  اعتماد توكن الخادم
                </Button>
              )}
            </>
          }
        />
        <ConnectionCard
          platform="TikTok"
          platformNote="الهوية والنشر"
          state={
            health.tiktokConnectionStatus === "connected"
              ? health.tiktokPublishReady
                ? "connected"
                : "degraded"
              : health.tiktokConnectionStatus === "degraded"
                ? "degraded"
                : health.tiktokConnectionStatus === "not_configured"
                  ? "not_configured"
                  : "unknown"
          }
          stateLabel={
            health.tiktokConnectionStatus === "connected"
              ? health.tiktokPublishReady
                ? "مربوط — النشر ممنوح"
                : "مربوط — النشر غير ممنوح"
              : health.tiktokConnectionStatus === "degraded"
                ? "متصل بصلاحيات ناقصة"
                : health.tiktokConnectionStatus === "not_configured"
                  ? "غير مربوط"
                  : "الحالة غير معروفة"
          }
          identity={health.tiktokDisplayName || (health.tiktokOpenId ? "حساب TikTok مربوط" : "لا يوجد حساب TikTok مربوط")}
          identityNote={
            health.tiktokOpenId
              ? "معرّف الحساب: " + health.tiktokOpenId
              : "الربط يبدأ من هنا ويعود إلى هذه الصفحة"
          }
          message={[
            health.tiktokConnectionMessage,
            health.tiktokPublishMessage,
            health.tiktokLastVerifiedAt
              ? null
              : "لم يُتحقق من الاعتماد منذ الربط: البطاقة تقرأ وجود اعتماد محفوظ، ولا شيء يعيد فحصه بعد.",
            health.tiktokConnectedAt
              ? "آخر ربط: " +
                formatAdminDateTime(health.tiktokConnectedAt, { locale: "ar-EG", ...({ dateStyle: "medium", timeStyle: "short" }) })
              : "لم يُسجَّل ربط بعد.",
          ]
            .filter(Boolean)
            .join(" · ")}
          facts={[
            {
              label: "الصلاحيات الممنوحة",
              value: health.tiktokGrantedScopes?.length
                ? health.tiktokGrantedScopes.join(" · ")
                : "لا صلاحيات مسجّلة",
            },
            {
              label: "آخر تحقق",
              value: health.tiktokLastVerifiedAt
                ? formatAdminDateTime(health.tiktokLastVerifiedAt, { locale: "ar-EG", dateStyle: "medium", timeStyle: "short" })
                : "لم يُتحقق منه بعد",
            },

          ]}
          grants="الربط الحالي يمنح user.info.basic فقط: قراءة اسم الحساب وصورته، ولا يمنح النشر. النشر إلى TikTok يحتاج video.publish، ويفتحه إعادة ربط توافق فيها على نشر الفيديو؛ وحتى ذلك الحين يبقى النشر متوقفًا. لا نطلب صلاحية الحذف."
          actions={
            <>
              <Button variant="outline" size="sm" disabled={busy || !canPublish} onClick={() => void connectTikTok()}>
                {tiktokLinked ? "إعادة ربط TikTok" : "ربط حساب TikTok"}
              </Button>
              {tiktokLinked && (
                <Button variant="outline" size="sm" disabled={busy || !canPublish} onClick={() => void disconnectTikTok()}>
                  فصل الحساب
                </Button>
              )}
            </>
          }
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:col-span-3">
          <StatCard
            label="عناصر Facebook المتوقفة بسبب الاعتماد"
            value={health.facebookAuthBlocked}
            note="عدّاد للطابور، لا تشخيص للتوكن الحالي"
            tone={health.facebookAuthBlocked > 0 ? "warning" : "neutral"}
          />
          <StatCard
            label="عناصر YouTube المتوقفة بسبب الاعتماد"
            value={health.youtubeAuthBlocked}
            note="عدّاد للطابور، لا تشخيص للتوكن الحالي"
            tone={health.youtubeAuthBlocked > 0 ? "warning" : "neutral"}
          />
        </div>
      </section>

      {health.facebookAuthBlocked > 0 && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm leading-6 text-brand-cream/60"
        >
          <p>
            يوجد {health.facebookAuthBlocked} عنصرًا قديمًا محجوبًا بسبب فشل اعتماد Facebook.
            هذا عدّاد للطابور وليس تشخيصًا للتوكن الحالي. إعادة ربط Facebook أو اعتماد توكن الخادم تحفظ الاعتماد فقط ولا تستأنف العناصر المحجوبة تلقائيًا. استخدم زر الاستئناف الصريح بعد مراجعة العناصر؛ يتطلب تأكيدًا وMFA، ولا يعيد إلا العناصر الواقعة ضمن نافذة النشر الحالية. العناصر التاريخية الأقدم تظل محجوبة.
          </p>
          {canPublish ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy || !health.facebookEnabled || health.facebookConnectionStatus !== "connected"}
              onClick={() => void releaseAuthBlockedQueue("facebook")}
            >
              استئناف نشر العناصر المحجوبة ({health.facebookAuthBlocked}) — يتطلب MFA
            </Button>
          ) : (
            <p className="text-xs">استئناف النشر يتطلب صلاحية social.publish.</p>
          )}
        </div>
      )}

      {health.youtubeAuthBlocked > 0 && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm leading-6 text-brand-cream/60"
        >
          <p>
            يوجد {health.youtubeAuthBlocked} عنصرًا متوقفًا بسبب اعتماد YouTube. إعادة ربط القناة تحفظ الاعتماد فقط؛ لا تستأنف الطابور تلقائيًا. بعد التحقق من صلاحية الرفع استخدم زر الاستئناف الصريح. العناصر الأقدم من نافذة النشر الحالية تظل محجوبة.
          </p>
          {canPublish ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy || !health.youtubeUploadReady}
              onClick={() => void releaseAuthBlockedQueue("youtube")}
            >
              استئناف نشر YouTube المحجوب ({health.youtubeAuthBlocked}) — يتطلب MFA
            </Button>
          ) : (
            <p className="text-xs">استئناف النشر يتطلب صلاحية social.publish.</p>
          )}
        </div>
      )}
        </>
      )}

      {activeView === "publishing" && (
        <>
      <div className="flex items-center justify-between gap-3 pt-2">
        <h2 className="text-lg font-bold text-brand-cream">ملخص الطابور</h2>
        <p className="text-xs text-brand-cream/45">{loading ? "جارٍ التحديث..." : "آخر قراءة مباشرة"}</p>
      </div>
      <section className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {STATUS_ORDER.map(status => (
          <button
            key={status}
            type="button"
            onClick={() => {
              setFilter(filter === status ? "all" : status);
              setActiveView("publishing");
            }}
            className={`rounded-2xl border p-4 text-right ${filter === status ? "border-brand-gold/40 bg-brand-gold/10" : "border-brand-gold/10 bg-black/15"}`}
          >
            <div className="text-xs text-brand-cream/50">
              {STATUS_LABELS[status]}
            </div>
            <div className="mt-1 text-2xl font-bold text-brand-gold">
              {countOrPending(items.filter(item => item.status === status).length)}
            </div>
          </button>
        ))}
      </section>
      <section className="grid gap-3 md:grid-cols-3">
        {(["youtube", "facebook_reels", "facebook"] as const).map(platform => {
          const stats = platformStats[platform] ?? {
            queued: 0,
            published: 0,
            failed: 0,
          };
          const total = stats.published + stats.failed;
          const successRate = total
            ? Math.round((stats.published / total) * 100)
            : null;
          return (
            <Card key={platform}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-brand-gold">
                  {platform === "youtube"
                    ? "YouTube"
                    : platform === "facebook_reels"
                      ? "Facebook Reels"
                      : "Facebook"}
                </span>
                <span className="text-xs text-brand-cream/40">
                  {loading
                    ? "…"
                    : successRate === null
                      ? "لا توجد نتائج"
                      : `${successRate}% نجاح`}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <b className="block text-lg text-emerald-300">
                    {countOrPending(stats.published)}
                  </b>
                  نُشر
                </div>
                <div>
                  <b className="block text-lg text-sky-300">{countOrPending(stats.queued)}</b>
                  قيد الانتظار
                </div>
                <div>
                  <b className="block text-lg text-red-300">{countOrPending(stats.failed)}</b>
                  فشل
                </div>
              </div>
            </Card>
          );
        })}
        <Card key="tiktok">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-brand-gold">TikTok</span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] ${tiktokLinked ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300" : "border-brand-gold/15 bg-brand-gold/10 text-brand-gold"}`}
            >
              {tiktokLinked ? "الحساب مربوط" : "الحساب غير مربوط"}
            </span>
          </div>
          <p className="mt-3 text-xs leading-5 text-brand-cream/55">
            ما سيُنشر: نفس الفيديو المعتمد الذي يذهب إلى YouTube وFacebook، بالعنوان والوصف نفسهما.
          </p>
          <p className="mt-1 text-xs leading-5 text-brand-cream/45">
            {lastTikTokPost
              ? "آخر نشر: " + lastTikTokPost
              : "آخر نشر: لا يوجد نشر بعد. لا نعرض صفرًا مكان عدد لم يُقرأ."}
          </p>
          <p className="mt-1 text-xs leading-5 text-brand-cream/40">الربط من بطاقة TikTok في قسم الاتصالات أعلاه.</p>
        </Card>
      </section>
      {oldestQueuedAt && (
        <p className="text-xs leading-5 text-brand-cream/40">
          أقدم عنصر قيد التشغيل أو الانتظار:{" "}
          <span dir="ltr">{oldestQueuedAt}</span>
        </p>
      )}
        </>
      )}

      {activeView === "analytics" && (
        <AdminPanelBoundary title="التحليلات">
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="text-xl font-bold text-brand-gold">تحليلات كل منصة على حدة</h2><p className="text-xs text-brand-cream/45">بيانات من مصادر المنصات الرسمية؛ الأرقام غير المتاحة لا تُعرض كأصفار.</p></div>
            <p className="text-xs text-brand-cream/40">آخر تجميع: {socialAnalytics?.capturedAt ? formatAdminDateTime(socialAnalytics.capturedAt, { locale: "ar-EG" }) : "غير متاح"}</p>
          </div>
          {socialAnalytics ? (
            <>
              <section className="grid gap-3 xl:grid-cols-3">
                {(["youtube","facebook","facebook_reels"] as const).map(platform => {
                  const stats = socialAnalytics.platform[platform] ?? { posts:0,views:0,likes:0,comments:0,shares:0 };
                  const title = platform === "youtube" ? "YouTube" : platform === "facebook" ? "Facebook Page" : "Facebook Reels";
                  return <Card key={platform} className="space-y-4">
                    <div className="flex items-center justify-between"><h3 className="font-bold text-brand-gold">{title}</h3><span className="text-xs text-brand-cream/45">{stats.posts} منشور منشور</span></div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {([["views","مشاهدات"],["likes","إعجابات"],["comments","تعليقات"],["shares","مشاركات"]] as const).map(([key,label]) => <div key={key} className="rounded-xl border border-brand-gold/10 p-3"><p className="text-[11px] text-brand-cream/45">{label}</p><p className="mt-1 text-lg font-bold tabular-nums text-brand-cream">{stats[key].toLocaleString("ar-EG")}</p></div>)}
                    </div>
                  </Card>;
                })}
              </section>
              <section className="grid gap-3 md:grid-cols-2">
                <Card className="space-y-3">
                  <h3 className="font-bold text-red-300">جمهور YouTube</h3>
                  <p className="text-sm text-brand-cream/60">{socialAnalytics.audience.youtube.channelName || "القناة"}</p>
                  <div className="grid grid-cols-2 gap-3">
                    {([["subscribers","إجمالي المشتركين"],["subscribersGained","مشتركون جدد · 28 يومًا"],["subscribersLost","مشتركون مفقودون · 28 يومًا"],["views28d","مشاهدات · 28 يومًا"],["likes28d","إعجابات · 28 يومًا"],["comments28d","تعليقات · 28 يومًا"],["shares28d","مشاركات · 28 يومًا"],["watchMinutes28d","دقائق المشاهدة · 28 يومًا"]] as const).map(([key,label]) => { const value = key === "subscribers" ? socialAnalytics.audience.youtube.subscribers : socialAnalytics.audience.youtube[key as keyof typeof socialAnalytics.audience.youtube]; return <div key={key} className="rounded-xl bg-black/15 p-3"><p className="text-[11px] text-brand-cream/45">{label}</p><p className="mt-1 font-bold tabular-nums">{typeof value === "number" ? value.toLocaleString("ar-EG") : "غير متاح"}</p></div>; })}
                  </div>
                </Card>
                <Card className="space-y-3">
                  <h3 className="font-bold text-blue-300">جمهور Facebook</h3>
                  <p className="text-sm text-brand-cream/60">{socialAnalytics.audience.facebook.pageName || "صفحة Facebook"}</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-black/15 p-3"><p className="text-xs text-brand-cream/45">المتابعون</p><p className="mt-1 text-xl font-bold">{socialAnalytics.audience.facebook.followers?.toLocaleString("ar-EG") ?? "غير متاح"}</p></div>
                    <div className="rounded-xl bg-black/15 p-3"><p className="text-xs text-brand-cream/45">إعجابات الصفحة</p><p className="mt-1 text-xl font-bold">{socialAnalytics.audience.facebook.pageLikes?.toLocaleString("ar-EG") ?? "غير متاح"}</p></div>
                  </div>
                  <p className="text-xs leading-5 text-brand-cream/45">إحصاءات منشورات Facebook/Reels تظهر بحسب ما تسمح به صلاحيات Meta لكل منشور.</p>
                </Card>
              </section>
              <Card className="space-y-3">
                <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-brand-gold">المنشورات المنشورة والتفاعل لكل منشور</h3><span className="text-xs text-brand-cream/40">آخر {socialAnalytics.posts.length} سجل</span></div>
                <AdminTable
                  rows={socialAnalytics.posts}
                  getRowKey={(post) => `${post.id}-${post.platform}`}
                  emptyTitle="لا توجد منشورات منشورة مسجلة بعد."
                  emptyDescription="يظهر هنا كل منشور نُشر فعلًا، بمشاهداته وتفاعله."
                  columns={[
                    {
                      key: "title",
                      header: "المحتوى",
                      render: (post) => <span className="font-semibold text-brand-cream">{post.title}</span>,
                    },
                    {
                      key: "platform",
                      header: "المنصة",
                      break: "keep",
                      render: (post) => post.platform === "youtube" ? "YouTube" : post.platform === "facebook_reels" ? "Facebook Reels" : "Facebook",
                    },
                    {
                      key: "published",
                      header: "تاريخ النشر",
                      break: "keep",
                      render: (post) => <span className="text-xs text-brand-cream/70">{formatAdminDate(post.publishedAt, { locale: "ar-EG" })}</span>,
                    },
                    { key: "views", header: "مشاهدات", align: "end", render: (post) => <span className="tabular-nums">{post.views?.toLocaleString("ar-EG") ?? "—"}</span> },
                    { key: "likes", header: "إعجابات", align: "end", render: (post) => <span className="tabular-nums">{post.likes?.toLocaleString("ar-EG") ?? "—"}</span> },
                    { key: "comments", header: "تعليقات", align: "end", render: (post) => <span className="tabular-nums">{post.comments?.toLocaleString("ar-EG") ?? "—"}</span> },
                    { key: "shares", header: "مشاركات", align: "end", render: (post) => <span className="tabular-nums">{post.shares?.toLocaleString("ar-EG") ?? "—"}</span> },
                    {
                      key: "link",
                      header: "الرابط",
                      break: "keep",
                      render: (post) => post.url ? <a href={post.url} target="_blank" rel="noreferrer" className="text-brand-gold underline">فتح</a> : "—",
                    },
                  ]}
                />
              </Card>
            </>
          ) : <Card><p className="text-sm text-brand-cream/50">لا تتوفر بيانات التحليلات حاليًا.</p></Card>}
        </section>
        </AdminPanelBoundary>
      )}
      {activeView === "publishing" && (
      <div className="space-y-4">
      <AdminCard className="space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="تصفية طابور النشر حسب المنصة">
          {([
            ["all", "كل المنصات"],
            ["youtube", "YouTube"],
            ["facebook", "Facebook"],
            ["facebook_reels", "Facebook Reels"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={platformFilter === value}
              onClick={() => setPlatformFilter(value)}
              className={`rounded-full border px-3 py-2 text-xs font-semibold transition ${platformFilter === value ? "border-brand-gold/40 bg-brand-gold/10 text-brand-gold" : "border-brand-gold/10 text-brand-cream/55 hover:border-brand-gold/25"}`}
            >
              {label} ({countOrPending(value === "all" ? queueOpenItems.length : queueOpenItems.filter(item => item.target_platforms.includes(value)).length)})
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-brand-gold">
              الإجراءات السريعة
            </h2>
            <p className="text-xs text-brand-cream/40">
              العناصر التي لم تجتز الفحص لا تُنشر. فيديوهات الأطفال تعتمد تلقائيًا بعد اجتياز فحوص الجودة الخمسة وفحص أمان الأطفال والتحقق من المصدر وبصمة الوسائط؛ الفيديوهات العامة المؤهلة تنتقل للنشر تلقائيًا. تبقى نتائج القنوات الناجحة محفوظة لمنع التكرار.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={!selectedPublishNowCount || busy}
              onClick={() => void runAction("publish_now")}
            >
              نشر المحدد الآن ({selectedPublishNowCount})
            </Button>
            <Button
              variant="outline"
              disabled={!selectedClaimableCount || busy}
              onClick={() => void claimFacebook()}
            >
              أضف المحدد إلى فيسبوك ({selectedClaimableCount})
            </Button>
            <Button
              variant="outline"
              disabled={!retryable.length || busy}
              onClick={() => void runAction("retry_all_failed")}
            >
              إعادة محاولة الظاهرة ({retryable.length})
            </Button>
            <Button
              variant="outline"
              disabled={!selectedRetryableCount || busy}
              onClick={() => void runAction("retry")}
            >
              إعادة المحدد ({selectedRetryableCount})
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void runAction("delete_failed")}
            >
              حذف الفاشلة الآمنة ({Math.min(localDeletable.length, LOCAL_SOCIAL_QUEUE_DELETE_BATCH_LIMIT)} / {localDeletable.length})
            </Button>
          </div>
        </div>
      </AdminCard>
        <AdminCard padded={false} className="hidden sm:block">
          {loading ? (
            <p className="p-8 text-center text-sm text-brand-cream/45">جاري تحميل طابور النشر…</p>
          ) : (
            <AdminTable
              rows={filtered}
              getRowKey={(item) => item.id}
              minWidthClassName="min-w-[52rem]"
              emptyTitle="لا توجد عناصر مطابقة."
              emptyDescription="غيّر تصفية المنصة أو الحالة لرؤية عناصر أخرى."
              columns={[
                {
                  key: "select",
                  header: (
                    <input
                      type="checkbox"
                      checked={allVisibleRetryableSelected}
                      onChange={toggleVisibleRetryable}
                      disabled={!visibleSelectable.length || busy}
                      aria-label="تحديد العناصر القابلة للنشر الظاهرة"
                    />
                  ),
                  render: (item) => (
                    <input
                      type="checkbox"
                      checked={selected.includes(item.id)}
                      disabled={!queueRowFacts(item).selectable || busy}
                      onChange={() =>
                        setSelected(current =>
                          current.includes(item.id)
                            ? current.filter(id => id !== item.id)
                            : [...current, item.id]
                        )
                      }
                      aria-label={`تحديد ${item.title}`}
                    />
                  ),
                },
                {
                  key: "title",
                  header: "العنوان",
                  className: "min-w-[12rem]",
                  // The content type is a machine slug that qualifies the title, so it sits under the
                  // title instead of holding a column of its own: at nine columns the table had no
                  // width left for the error block and the browser answered by squeezing it into a
                  // strip one character wide.
                  render: (item) => (
                    <div>
                      <span className="font-semibold text-brand-cream">{item.title}</span>
                      <span className="mt-0.5 block text-[11px] text-brand-cream/45">{item.content_type}</span>
                    </div>
                  ),
                },
                {
                  key: "platforms",
                  header: "المنصات والإحصاءات",
                  // What happened on each platform and what it did there are one question about one
                  // platform, so they share a cell. As two columns the pair needed 330px of an 884px
                  // card and the title was left with 111px, which broke every Arabic title mid-word.
                  render: (item) => (
                    <div>
                      <PlatformStateStrip entries={platformStateEntries(item, queueRowFacts(item).deferredAt)} />
                      <p className="mt-1 text-[11px] leading-4 text-brand-cream/50">
                        {[youtubeInsightsSummary(item), facebookReelsInsightsSummary(item, health.facebookInsightsPermissionGranted === true)].filter(value => value !== "—").join(" · ")}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "actions",
                  header: "إجراءات",
                  render: (item) => (
                    <div className="flex flex-col items-start gap-1.5">
                      {failedPlatformsOf(item).length > 0 && (
                        <button
                          type="button"
                          disabled={busy || !canPublish}
                          onClick={() => void retryRowPlatforms(item)}
                          className="whitespace-nowrap rounded-lg border border-amber-400/25 bg-amber-400/10 px-2 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/20 disabled:opacity-50"
                        >
                          ↻ أعد محاولة الفاشل ({failedPlatformsOf(item).length})
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openDelete(item)}
                        className="whitespace-nowrap rounded-lg border border-red-400/25 bg-red-400/10 px-2 py-1 text-[11px] font-semibold text-red-100 hover:bg-red-400/20 disabled:opacity-50"
                      >
                        حذف…
                      </button>
                    </div>
                  ),
                },
                {
                  key: "status",
                  header: "الحالة والموعد",
                  className: "min-w-[6rem]",
                  // When a row goes out is part of its state, not a separate fact, so the chip and the
                  // time share a cell: scheduled rows read as a date, immediate ones as "فوري".
                  render: (item) => {
                    const { status, deferredAt } = queueRowFacts(item);
                    return (
                      <div>
                        <span className={`inline-block rounded-full border px-2 py-1 text-xs ${STATUS_CLASSES[status]}`}>
                          {STATUS_LABELS[status]}
                        </span>
                        <span className="mt-1 block text-[11px] text-brand-cream/40" dir="ltr">{item.scheduled_at ?? "فوري"}</span>
                      </div>
                    );
                  },
                },
                {
                  key: "error",
                  header: "الخطأ",
                  className: "min-w-[11rem]",
                  render: (item) => {
                    const { deferredAt } = queueRowFacts(item);
                    return (
                      <div className="text-xs">
                        {item.videoApproval && !item.videoApproval.approved && (
                          <div className="mb-2 space-y-1 rounded-lg border border-amber-400/20 bg-amber-400/5 p-2 text-brand-cream/60">
                            <p className="font-semibold">موقوف — فحوص الجودة الآلية غير مكتملة</p>
                            <p className="leading-5">{item.videoApproval.reason}</p>
                            {!!item.videoApproval.missingChecks.length && (
                              <p className="text-[11px] text-amber-100/70">الناقص: {item.videoApproval.missingChecks.map(key => QA_CHECK_LABELS[key] ?? key).join("، ")}</p>
                            )}
                            <Link href="/admin/video/requests" className="inline-flex font-semibold text-brand-gold underline underline-offset-2">عرض تشخيص فحوص الفيديو</Link>
                          </div>
                        )}
                        {deferredAt && (
                          <p className="mb-1 text-amber-300/80">
                            مؤجل تلقائيًا حتى {formatDeferredAt(deferredAt)}
                          </p>
                        )}
                        {item.error_message && !(/Facebook Reels publishing paused by provider cooldown until/i.test(item.error_message)) && (
                          <p className="text-red-300/80">{item.error_message}</p>
                        )}
                        {!deferredAt && !item.error_message && "—"}
                      </div>
                    );
                  },
                },
              ]}
            />
          )}
        </AdminCard>
        <div className="space-y-2 sm:hidden">
          {filtered.map(item => {
            const status = STATUS_ORDER.includes(item.status as Status)
              ? (item.status as Status)
              : "failed";
            const deferredAt = facebookReelsDeferredUntil(item);
            const selectable = status === "failed" || status === "partial" || (status === "queued" && (!isVideoQueueItem(item) || item.videoApproval?.approved === true));
            return (
              <article key={item.id} className="space-y-3 rounded-2xl border border-brand-gold/10 bg-black/15 p-3">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={selected.includes(item.id)}
                    disabled={!selectable || busy}
                    onChange={() =>
                      setSelected(current =>
                        current.includes(item.id)
                          ? current.filter(id => id !== item.id)
                          : [...current, item.id]
                      )
                    }
                    aria-label={`تحديد ${item.title}`}
                    className="mt-1"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-sm font-semibold leading-6 text-brand-cream">{item.title}</h3>
                    <p className="mt-1 text-xs text-brand-cream/50">{item.content_type}</p>
                    <div className="mt-2">
                      <PlatformStateStrip entries={platformStateEntries(item, deferredAt)} />
                    </div>
                    <p className="mt-1 text-xs text-brand-cream/55">{[youtubeInsightsSummary(item), facebookReelsInsightsSummary(item, health.facebookInsightsPermissionGranted === true)].filter(value => value !== "—").join(" · ")}</p>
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
              </article>
            );
          })}
          {!loading && filtered.length === 0 && (
            <p className="rounded-xl border border-brand-gold/10 p-8 text-center text-sm text-brand-cream/40">
              لا توجد عناصر مطابقة.
            </p>
          )}
        </div>
      </div>
      )}

      {activeView === "publishing" && (
        <section className="space-y-4">
          <Card className="space-y-3 border-brand-gold/15">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-brand-gold">الفيديوهات المنشورة</h2>
                <p className="mt-1 text-xs leading-6 text-brand-cream/55">
                  الحذف هنا يزيل المنشور من المنصة نفسها. سجل ZIKR ونتائج النشر يظلان محفوظين للمراجعة والتدقيق.
                </p>
              </div>
              <p className="text-xs text-brand-cream/55">نسخة الفيديو داخل ZIKR لا تُحذف من هذا الإجراء؛ حذف النسخ الاحتياطية يخضع لمراجعة الاحتفاظ المنفصلة بعد التحقق من النسخ البديلة.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/5 p-3">
                <p className="text-xs text-brand-cream/50">إجمالي المنشور</p>
                <p className="mt-1 text-2xl font-bold text-emerald-200">{countOrPending(publishedVideos.length)}</p>
              </div>
              <div className="rounded-xl border border-amber-400/15 bg-amber-400/5 p-3">
                <p className="text-xs leading-5 text-amber-100/75">الحذف منشورًا منشورًا: لا يوجد حذف جماعي للمنشورات، لأن ما يُحذف من منصة لا يعود.</p>
              </div>
            </div>
          </Card>

          {loading && <Card className="p-8 text-center text-sm text-brand-cream/45">جاري تحميل سجل المنشورات…</Card>}
          {!loading && publishedVideos.length === 0 && (
            <Card className="space-y-2 p-10 text-center">
              <p className="font-semibold text-brand-cream/75">لا توجد فيديوهات منشورة في سجل الطابور.</p>
              <p className="text-sm text-brand-cream/45">بعد تأكيد نشر فيديو على منصة، سيظهر هنا مع معرفه وأدوات إدارة كل منصة.</p>
            </Card>
          )}

          <div className="grid gap-3">
            {publishedVisible.map(item => (
              <Card key={item.id} className="space-y-4 border-brand-gold/10 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words font-bold text-brand-cream">{item.title}</h3>
                      <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-1 text-[11px] text-brand-cream/60">نُشر</span>
                    </div>
                    <p className="mt-1 text-xs text-brand-cream/45">{item.content_type} · {formatAdminDateTime(item.published_at ?? item.created_at, { locale: "ar-EG" })}</p>
                  </div>
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => void load()}>تحديث</Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {item.target_platforms.map(platform => {
                    const delivery = platformDelivery(item, platform);
                    const deletion = platformDeletion(item, platform);
                    const remoteId = typeof delivery?.remoteId === "string" ? delivery.remoteId : "";
                    const delivered = delivery?.ok === true && Boolean(remoteId);
                    const deleted = deletion?.status === "deleted";
                    const href = publishedPlatformUrl(item, platform);
                    const remoteDeleteSupported = remoteDeletePlatforms.has(platform);
                    const hasSafeDeleteId = delivered && !deleted && remoteDeleteSupported;
                    return (
                      <div key={platform} className="space-y-2 rounded-xl border border-brand-gold/10 bg-black/15 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-brand-cream">{PLATFORM_LABELS[platform] ?? platform}</span>
                          <span className={`rounded-full border px-2 py-1 text-[11px] ${deleted ? "border-slate-400/20 bg-slate-400/10 text-slate-300" : delivered ? "border-emerald-400/20 bg-emerald-400/10 text-brand-cream/60" : "border-amber-400/20 bg-amber-400/10 text-brand-cream/60"}`}>
                            {deleted ? "محذوف من المنصة" : delivered ? "منشور على المنصة" : "معرّف النشر غير متاح"}
                          </span>
                        </div>
                        {remoteId ? <p className="break-all font-mono text-[11px] text-brand-cream/40" dir="ltr">{remoteId}</p> : <p className="text-xs leading-5 text-amber-100/65">لا يوجد معرّف منشور محفوظ لهذا السجل؛ لا يمكن تنفيذ حذف آمن.</p>}
                        {deletion?.status === "failed" && typeof deletion.error === "string" && <p className="text-xs leading-5 text-red-300/80">{deletion.error}</p>}
                        {platform === "youtube" && !health.youtubeDeleteReady && <p className="text-xs leading-5 text-amber-200/80">حذف فيديو YouTube يحتاج إعادة ربط بالموافقة على صلاحية الحذف (youtube.force-ssl). حتى ذلك الحين لا يظهر زر حذف، لأن الطلب سيرفض.</p>}
                        {deleted && typeof deletion.deletedAt === "string" && <p className="text-[11px] text-brand-cream/40">تاريخ الحذف: {formatAdminDateTime(deletion.deletedAt, { locale: "ar-EG" })}</p>}
                        <div className="flex flex-wrap gap-2">
                          {href && !deleted && <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-lg border border-brand-gold/15 px-3 py-2 text-xs text-brand-gold underline underline-offset-2">فتح المنشور</a>}
                          <Button
                            size="sm"
                            variant="outline" className="border-red-400/30 text-brand-cream/60 hover:bg-red-400/10"
                            disabled={!hasSafeDeleteId || busy}
                            onClick={() => openDelete(item, [platform])}
                          >
                            {remoteDeleteSupported ? `حذف من ${PLATFORM_LABELS[platform] ?? platform}` : "حذف YouTube غير متاح"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
          {publishedVideos.length > PUBLISHED_LOG_PREVIEW && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-gold/10 bg-paper-raised px-3 py-2 text-xs text-ink-soft">
              <span>
                عرض {publishedVisible.length.toLocaleString("ar-EG-u-nu-latn")} من{" "}
                {publishedVideos.length.toLocaleString("ar-EG-u-nu-latn")} منشورًا، الأحدث أولًا
              </span>
              <button
                type="button"
                onClick={() => setShowAllPublished(current => !current)}
                className="rounded-lg border border-brand-gold/25 px-2.5 py-1 transition hover:bg-brand-gold/10"
              >
                {showAllPublished ? "عرض الأحدث فقط" : "عرض الكل (" + publishedVideos.length.toLocaleString("ar-EG-u-nu-latn") + ")"}
              </button>
            </div>
          )}
        </section>
      )}
      {deleteTarget && (
        <DeletePostDialog
          title={deleteTarget.title}
          dateText={
            deleteTarget.published_at
              ? formatAdminDate(deleteTarget.published_at, { locale: "ar-EG" })
              : formatAdminDate(deleteTarget.created_at, { locale: "ar-EG" })
          }
          platformText={
            platformStateEntries(deleteTarget, facebookReelsDeferredUntil(deleteTarget))
              .map(entry => entry.label + " (" + (entry.state === "published" ? "نُشر" : entry.state === "failed" ? "فشل" : entry.state === "pending" ? "قيد الانتظار" : entry.state === "deferred" ? "مؤجل" : "لم يُحاول") + ")")
              .join(" · ") || "لا منصات مستهدفة"
          }
          options={deleteOptionsFor(deleteTarget, deleteScope)}
          busy={busy}
          error={deleteDialogError}
          onCancel={closeDelete}
          onConfirm={(option) => void handleDeleteOption(option)}
        />
      )}
    </Container>
  );
}
