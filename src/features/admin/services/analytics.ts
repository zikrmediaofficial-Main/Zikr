import "server-only";
import { formatAdminDate } from "@/features/admin/lib/format-date";

import { ANALYTICS_ROW_LIMITS, isTruncated, partialSources, periodTotalFromBuckets } from "./analytics-completeness";
import { unstable_cache } from "next/cache";
import { createAdminClient, supabaseServerAdminCount, supabaseServerAdminRequest } from "@/lib/supabase/server";

export interface TopArticle {
  id: string;
  title: string;
  views: number;
  slug: string;
}

export type AdminAnalytics = {
  stats: Record<string, number | null>;
  topArticles: TopArticle[];
  topArticlesAvailable: boolean;
  /** Published articles in the catalogue, so an empty list can say which fact is true. */
  publishedArticlesCount: number | null;
  userCount: number | null;
  activeUsers: number | null;
  /** Rows returned by the latest-500 page-view sample. Never larger than 500. */
  dashboardVisits: number | null;
  /** Exact page views in the window, from the count-only read. Null when that read failed. */
  dashboardVisitsTotal: number | null;
  activityByDay: Array<{ label: string; count: number }>;
  /** Whether the bars are counted exactly (per bucket) or summed from the 500-row sample. */
  activitySource: "exact" | "sample";
  routeViews: Array<{ route: string; views: number }>;
  templatePerformance: TemplatePerformance[];
  templatePerformanceAvailable: boolean;
  /** Whether the per-scene request counts are totals over every row or counts from the 1,000-row sample. */
  templateTotalsSource: "exact" | "sample";
  unavailable: string[];
  /** Sources whose query hit its row limit, so their numbers are lower bounds. */
  partial: string[];
  /** Which sampled sources came back at their row limit, so their counts are floors. */
  truncated: {
    pageViews: boolean;
    auditEvents: boolean;
    videoRequests: boolean;
  };
  /** Exact totals for the sampled sources, when the count query succeeds. */
  sampleTotals: {
    pageViews: number | null;
    auditEvents: number | null;
    videoRequests: number | null;
  };
  generatedAt: string;
  periodStart: string;
  /** How many days the window covers. The page's range switch selects it. */
  rangeDays: number;
};

export type TemplatePerformance = {
  scene: string;
  totalRequests: number;
  completedRequests: number;
  failedRequests: number;
  activeRequests: number;
  measuredRenders: number;
  averageRenderDurationMs: number | null;
  fastestRenderDurationMs: number | null;
  slowestRenderDurationMs: number | null;
};

const CONTENT_TABLES = [
  "articles",
  "stories",
  "duas",
  "prophets",
  "companions",
  "scholars",
  "videos",
  "quran_surahs",
] as const;

const CONTENT_LABELS: Record<(typeof CONTENT_TABLES)[number], string> = {
  articles: "المقالات",
  stories: "القصص",
  duas: "الأدعية",
  prophets: "الأنبياء",
  companions: "الصحابة",
  scholars: "العلماء",
  videos: "الفيديوهات",
  quran_surahs: "السور القرآنية",
};

const DAY_MS = 86_400_000;

async function safeCount(table: string): Promise<number | null> {
  try {
    return await supabaseServerAdminCount(table);
  } catch {
    return null;
  }
}

async function safeFilteredCount(
  table: string,
  filter: { column: string; value?: string; op?: "eq" | "gte" | "notNull" },
): Promise<number | null> {
  try {
    return await supabaseServerAdminCount(table, filter);
  } catch {
    return null;
  }
}

/** The windows the analytics page offers. Anything else falls back to a week. */
export const ANALYTICS_RANGES = [7, 28, 90] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export function resolveAnalyticsRange(value: unknown): AnalyticsRange {
  const parsed = Number(value);
  return (ANALYTICS_RANGES as readonly number[]).includes(parsed) ? (parsed as AnalyticsRange) : 7;
}

async function exactDailyPageViews(periodStart: string, bucketDays: number): Promise<Map<number, number> | null> {
  try {
    const { data, error } = await createAdminClient().rpc("admin_page_views_daily", {
      p_start: periodStart,
      p_bucket_days: bucketDays,
    });
    if (error || !Array.isArray(data)) return null;
    const buckets = new Map<number, number>();
    for (const row of data as Array<{ bucket_start: string; views: number | string }>) {
      const at = Date.parse(row.bucket_start);
      if (Number.isFinite(at)) buckets.set(at, Number(row.views) || 0);
    }
    return buckets;
  } catch {
    return null;
  }
}

async function exactSceneTotals(): Promise<Map<string, { total: number; completed: number; failed: number; active: number }> | null> {
  try {
    const { data, error } = await createAdminClient().rpc("video_generation_scene_totals");
    if (error || !Array.isArray(data)) return null;
    const totals = new Map<string, { total: number; completed: number; failed: number; active: number }>();
    for (const row of data as Array<{
      scene: string;
      total_requests: number | string;
      completed_requests: number | string;
      failed_requests: number | string;
      active_requests: number | string;
    }>) {
      totals.set(String(row.scene).trim(), {
        total: Number(row.total_requests) || 0,
        completed: Number(row.completed_requests) || 0,
        failed: Number(row.failed_requests) || 0,
        active: Number(row.active_requests) || 0,
      });
    }
    return totals;
  } catch {
    return null;
  }
}

export async function getAdminAnalytics(rangeDays: AnalyticsRange = 7): Promise<AdminAnalytics> {
  return getCachedAdminAnalytics(rangeDays);
}

// Authorization remains outside this cache in the page. Only aggregate counts,
// operational activity summaries, and editorial rankings are cached for 30s.
const getCachedAdminAnalytics = unstable_cache(
  loadAdminAnalytics,
  ["admin-analytics-v3"],
  { revalidate: 30, tags: ["admin-analytics"] },
);

async function loadAdminAnalytics(rangeDays: AnalyticsRange): Promise<AdminAnalytics> {
  const now = new Date();
  const todayUtcStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const periodStartMs = todayUtcStart - (rangeDays - 1) * DAY_MS;
  const periodStart = new Date(periodStartMs).toISOString();

  const [counts, topArticlesResult, userCount, viewsRes, auditRes, templateRes] = await Promise.all([
    Promise.all(CONTENT_TABLES.map((table) => safeCount(table))),
    getTopArticles(),
    safeCount("profiles"),
    supabaseServerAdminRequest<Array<{ route: string; viewed_at: string }>>(
      "/rest/v1/admin_page_views?select=route,viewed_at&viewed_at=gte." +
        encodeURIComponent(periodStart) +
        "&order=viewed_at.desc&limit=500",
    )
      .then((rows) => ({ ok: true, rows }))
      .catch(() => ({ ok: false, rows: [] as Array<{ route: string; viewed_at: string }> })),
    supabaseServerAdminRequest<Array<{ actor_user_id: string | null; created_at: string; action: string }>>(
      "/rest/v1/admin_audit_events?select=actor_user_id,created_at,action&created_at=gte." +
        encodeURIComponent(periodStart) +
        "&order=created_at.desc&limit=500",
    )
      .then((rows) => ({ ok: true, rows }))
      .catch(() => ({
        ok: false,
        rows: [] as Array<{ actor_user_id: string | null; created_at: string; action: string }>,
      })),
    supabaseServerAdminRequest<Array<{ scene: string; status: string; render_duration_ms: number | null }>>(
      "/rest/v1/video_generation_requests?scene=not.is.null&select=scene,status,render_duration_ms&order=created_at.desc&limit=1000",
    )
      .then((rows) => ({ ok: true, rows }))
      .catch(() => ({
        ok: false,
        rows: [] as Array<{ scene: string; status: string; render_duration_ms: number | null }>,
      })),
  ]);

  // Review finding P3: exact totals alongside the sampled indicator reads, so a
  // partial source can be read as "latest N of M" instead of only a lower bound.
  const [pageViewsTotal, auditEventsTotal, videoRequestsTotal, publishedArticlesTotal] = await Promise.all([
    viewsRes.ok ? safeFilteredCount("admin_page_views", { column: "viewed_at", value: periodStart, op: "gte" }) : null,
    auditRes.ok ? safeFilteredCount("admin_audit_events", { column: "created_at", value: periodStart, op: "gte" }) : null,
    templateRes.ok ? safeFilteredCount("video_generation_requests", { column: "scene", op: "notNull" }) : null,
    safeFilteredCount("articles", { column: "published", value: "true", op: "eq" }),
  ]);

  const unavailable: string[] = [];
  if (userCount === null) unavailable.push("المستخدمون");
  if (!viewsRes.ok) unavailable.push("زيارات لوحة التحكم");
  if (!auditRes.ok) unavailable.push("نشاط الإدارة");
  if (!topArticlesResult.available) unavailable.push("أداء المقالات");
  if (!templateRes.ok) unavailable.push("أداء القوالب البصرية");

  const unavailableContent = CONTENT_TABLES.filter((table, index) => counts[index] === null).map(
    (table) => CONTENT_LABELS[table],
  );
  if (unavailableContent.length) {
    unavailable.push("إحصاءات المحتوى: " + unavailableContent.join("، "));
  }

  const recentViews = viewsRes.ok
    ? viewsRes.rows.filter((row) => {
        const timestamp = Date.parse(row.viewed_at);
        return Number.isFinite(timestamp) && timestamp >= periodStartMs && timestamp <= now.getTime();
      })
    : [];
  const recentAuditEvents = auditRes.ok
    ? auditRes.rows.filter((row) => {
        const timestamp = Date.parse(row.created_at);
        return Number.isFinite(timestamp) && timestamp >= periodStartMs && timestamp <= now.getTime();
      })
    : [];

  const activeUsers = auditRes.ok
    ? new Set(recentAuditEvents.filter((row) => row.actor_user_id).map((row) => row.actor_user_id)).size
    : null;

  const routeMap = new Map<string, number>();
  for (const row of recentViews) {
    routeMap.set(row.route, (routeMap.get(row.route) ?? 0) + 1);
  }

  // A day per bar for a week or a month; a week per bar for a quarter, because
  // ninety daily bars on a phone is a smear rather than a reading.
  const bucketDays = rangeDays > 28 ? 7 : 1;
  const bucketCount = Math.ceil(rangeDays / bucketDays);
  const bucketOf = (ms: number) => {
    const date = new Date(ms);
    const utcDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const index = Math.floor((utcDay - periodStartMs) / DAY_MS / bucketDays);
    return periodStartMs + Math.max(0, Math.min(bucketCount - 1, index)) * bucketDays * DAY_MS;
  };
  const dayMap = new Map<number, number>();
  for (let index = 0; index < bucketCount; index += 1) {
    dayMap.set(periodStartMs + index * bucketDays * DAY_MS, 0);
  }
  for (const row of recentViews) {
    const timestamp = Date.parse(row.viewed_at);
    if (!Number.isFinite(timestamp) || timestamp < periodStartMs) continue;
    const key = bucketOf(timestamp);
    if (dayMap.has(key)) dayMap.set(key, (dayMap.get(key) ?? 0) + 1);
  }

  const [exactBuckets, exactScenes] = await Promise.all([
    exactDailyPageViews(periodStart, bucketDays),
    exactSceneTotals(),
  ]);
  if (exactBuckets) {
    for (const key of [...dayMap.keys()]) dayMap.set(key, exactBuckets.get(key) ?? 0);
  }
  // One count for both the tile and the bars: a second count over the same
  // predicate at a second instant is how the tile and its own bars disagreed by one.
  const exactPageViewTotal = periodTotalFromBuckets(exactBuckets);

  const templateMap = new Map<string, { total: number; completed: number; failed: number; active: number; durations: number[] }>();
  for (const row of templateRes.rows) {
    const scene = row.scene.trim();
    if (!scene) continue;
    const current = templateMap.get(scene) ?? { total: 0, completed: 0, failed: 0, active: 0, durations: [] };
    current.total += 1;
    if (row.status === "completed") current.completed += 1;
    else if (row.status === "failed") current.failed += 1;
    else current.active += 1;
    if (Number.isFinite(row.render_duration_ms) && (row.render_duration_ms ?? 0) >= 0) {
      current.durations.push(row.render_duration_ms as number);
    }
    templateMap.set(scene, current);
  }
  if (exactScenes) {
    for (const [scene, totals] of exactScenes) {
      const current = templateMap.get(scene) ?? { total: 0, completed: 0, failed: 0, active: 0, durations: [] };
      current.total = totals.total;
      current.completed = totals.completed;
      current.failed = totals.failed;
      current.active = totals.active;
      templateMap.set(scene, current);
    }
  }
  const templatePerformance = [...templateMap.entries()]
    .map(([scene, value]) => ({
      scene,
      totalRequests: value.total,
      completedRequests: value.completed,
      failedRequests: value.failed,
      activeRequests: value.active,
      measuredRenders: value.durations.length,
      averageRenderDurationMs: value.durations.length
        ? Math.round(value.durations.reduce((sum, duration) => sum + duration, 0) / value.durations.length)
        : null,
      fastestRenderDurationMs: value.durations.length ? Math.min(...value.durations) : null,
      slowestRenderDurationMs: value.durations.length ? Math.max(...value.durations) : null,
    }))
    .sort((a, b) => (b.measuredRenders - a.measuredRenders) || (a.averageRenderDurationMs ?? Number.POSITIVE_INFINITY) - (b.averageRenderDurationMs ?? Number.POSITIVE_INFINITY));

  return {
    stats: Object.fromEntries(
      CONTENT_TABLES.map((table, index) => [table, counts[index]]),
    ) as Record<string, number | null>,
    topArticles: topArticlesResult.rows,
    topArticlesAvailable: topArticlesResult.available,
    publishedArticlesCount: publishedArticlesTotal,
    userCount,
    activeUsers,
    dashboardVisits: viewsRes.ok ? recentViews.length : null,
    dashboardVisitsTotal: exactPageViewTotal ?? (viewsRes.ok ? pageViewsTotal : null),
    activitySource: exactBuckets ? "exact" : "sample",
    activityByDay: [...dayMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([key, count]) => ({
        label:
          rangeDays <= 7
            ? formatAdminDate(key, { locale: "ar-EG-u-nu-latn", ...({ weekday: "short", timeZone: "UTC" }) })
            : formatAdminDate(key, { locale: "ar-EG-u-nu-latn", ...({ day: "numeric", month: "short", timeZone: "UTC" }) }),
        count,
      })),
    routeViews: [...routeMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([route, views]) => ({ route, views })),
    templatePerformance,
    templatePerformanceAvailable: templateRes.ok,
    templateTotalsSource: exactScenes ? "exact" : "sample",
    unavailable,
    partial: partialSources({
      pageViews: { ok: viewsRes.ok, count: viewsRes.rows.length },
      auditEvents: { ok: auditRes.ok, count: auditRes.rows.length },
      videoRequests: { ok: templateRes.ok, count: templateRes.rows.length },
      // The samples still supply the shape; the totals come from the aggregates when they answered.
      exact: { pageViews: Boolean(exactBuckets), videoRequests: Boolean(exactScenes) },
    }),
    truncated: {
      pageViews: viewsRes.ok && isTruncated(viewsRes.rows.length, ANALYTICS_ROW_LIMITS.pageViews),
      auditEvents: auditRes.ok && isTruncated(auditRes.rows.length, ANALYTICS_ROW_LIMITS.auditEvents),
      videoRequests: templateRes.ok && isTruncated(templateRes.rows.length, ANALYTICS_ROW_LIMITS.videoRequests),
    },
    sampleTotals: {
      pageViews: pageViewsTotal,
      auditEvents: auditEventsTotal,
      videoRequests: videoRequestsTotal,
    },
    generatedAt: now.toISOString(),
    periodStart,
    rangeDays,
  };
}

async function getTopArticles(): Promise<{ rows: TopArticle[]; available: boolean }> {
  try {
    const data = await supabaseServerAdminRequest<
      Array<{ id: string; title: string; views: number | null; slug: string }>
    >("/rest/v1/articles?select=id,title,views,slug&published=eq.true&order=views.desc.nullslast&limit=10");
    return {
      rows: data.map((row) => ({ id: row.id, title: row.title, views: row.views ?? 0, slug: row.slug })),
      available: true,
    };
  } catch (error) {
    console.error("[admin/analytics] failed to load top articles:", error);
    return { rows: [], available: false };
  }
}

export async function recordAdminPageView(route: string, actorUserId: string | null) {
  const pathname = route.trim().split(/[?#]/, 1)[0] ?? "";
  if (pathname !== "/admin" && !pathname.startsWith("/admin/")) return;
  await supabaseServerAdminRequest("/rest/v1/admin_page_views", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ route: pathname.slice(0, 180), actor_user_id: actorUserId }),
  }).catch((error) => console.warn("[admin/analytics] page view not recorded", error));
}
