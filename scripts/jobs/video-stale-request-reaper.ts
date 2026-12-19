/**
 * The reaper on its own clock.
 *
 * The lease was never the gap: VIDEO_STALE_AFTER_MINUTES is 30 and the claim filter only accepts
 * pending and retry_wait, so a stuck row never blocks new work. The gap was that the reclaim lived
 * inside a worker run, so a row stuck at 05:23 waited for the next run — five and a half hours on
 * the cron cadence — and nothing said so.
 *
 * This runs every fifteen minutes, applies the same decision the worker applies
 * (decideStaleRecovery, one rule in one place), and writes a row into the panel's own notification
 * list when it recovers anything. A recovery nobody can see is the same silence with extra steps.
 *
 * Env: SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY,
 *      VIDEO_STALE_AFTER_MINUTES (default 30), VIDEO_MAX_RETRIES (default 3), DRY_RUN=1 to report only.
 */
import { decideStaleRecovery } from "../../src/features/videos/services/stale-request-recovery";

const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/$/, "");
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
const staleAfterMinutes = Math.max(5, Number(process.env.VIDEO_STALE_AFTER_MINUTES ?? 30) || 30);
const maxRetries = Math.min(8, Math.max(1, Number(process.env.VIDEO_MAX_RETRIES ?? 3) || 3));
const dryRun = process.env.DRY_RUN === "1";

if (!url || !key) {
  console.error("[video-reaper] SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  process.exit(2);
}

async function rest(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new Error(`${path} → ${response.status} ${await response.text().catch(() => "")}`.slice(0, 400));
  }
  return response.json().catch(() => null);
}

type StaleRow = { id: string; generation_attempts?: number | null; updated_at?: string | null; video_url?: string | null };

const staleBefore = new Date(Date.now() - staleAfterMinutes * 60_000).toISOString();
const rows = (await rest(
  `video_generation_requests?status=eq.processing&updated_at=lt.${encodeURIComponent(staleBefore)}&select=id,generation_attempts,updated_at,video_url&limit=50`,
)) as StaleRow[] | null;

const stale = rows ?? [];
console.log(`[video-reaper] ${stale.length} row(s) past the ${staleAfterMinutes}-minute lease as of ${staleBefore}`);
if (stale.length === 0) process.exit(0);

const recovered: Array<{ id: string; status: string; countedAsAttempt: boolean }> = [];
for (const row of stale) {
  const decision = decideStaleRecovery({ attempts: row.generation_attempts, videoUrl: row.video_url, maxRetries });
  const now = new Date().toISOString();
  const filter = `id=eq.${encodeURIComponent(row.id)}&status=eq.processing&updated_at=eq.${encodeURIComponent(row.updated_at ?? "")}`;
  if (dryRun) {
    console.log(`[video-reaper] would recover ${row.id} → ${decision.status} (attempts ${decision.attempts})`);
    recovered.push({ id: row.id, status: decision.status, countedAsAttempt: decision.countedAsAttempt });
    continue;
  }
  const updated = (await rest(`video_generation_requests?${filter}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      status: decision.status,
      generation_attempts: decision.attempts,
      last_attempt_at: decision.countedAsAttempt ? now : null,
      next_retry_at: null,
      error_message: decision.errorMessage,
      error_details: decision.errorDetails,
      updated_at: now,
    }),
  })) as Array<{ id: string }> | null;
  if (updated?.[0]) recovered.push({ id: row.id, status: decision.status, countedAsAttempt: decision.countedAsAttempt });
}

if (recovered.length === 0) {
  console.log("[video-reaper] nothing recovered (rows moved between the read and the write).");
  process.exit(0);
}

const completed = recovered.filter((row) => row.status === "completed").length;
const retried = recovered.filter((row) => row.status === "retry_wait").length;
const failed = recovered.filter((row) => row.status === "failed").length;
const summary = `${recovered.length} صف عالق: ${completed} أُعيد إلى مكتمل (فيلم جاهز لم يُحاول)، ${retried} أُعيد إلى الانتظار، ${failed} فشل.`;
console.log(`[video-reaper] recovered: ${JSON.stringify(recovered)}`);

if (!dryRun) {
  await rest("notifications", {
    method: "POST",
    body: JSON.stringify({
      user_id: null,
      title: "استعادة صفوف فيديو عالقة",
      body: `${summary} السبب مسجَّل على كل صف، والقاعدة: صف بلا محاولة وفيه فيلم يعود مكتملًا لا يُعاد توليده.`,
      type: "ops",
      read: false,
      metadata: { source: "video-stale-request-reaper", recovered, staleBefore },
    }),
  }).catch((error) => console.error("[video-reaper] recovered, but the notification row could not be written:", error));
}

process.exit(0);
