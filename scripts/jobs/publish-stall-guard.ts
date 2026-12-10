/**
 * Fails loudly when publishing goes quiet.
 *
 * Publishing is drained by two triggers: the publisher's own GitHub schedule,
 * which drops ticks under load, and the app's five-minute external trigger. If
 * both go silent, nothing announces it and the channel simply stops posting.
 * This guard looks at the queue itself: a row that has been due for more than
 * STALL_GRACE_MINUTES and is still queued, or a queue with no publish in
 * STALL_SILENCE_HOURS, is a stall.
 *
 * On a stall it dispatches one publisher run (self-heal) and exits non-zero, so
 * the failed workflow run is the alert. It never publishes anything itself.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";

type QueueRow = { id: string; title: string | null; scheduled_at: string; status: string };
type PublishedRow = { published_at: string | null };

function minutes(name: string, fallback: number) {
  const value = Number(process.env[name] ?? "");
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

async function main() {
  const graceMinutes = minutes("STALL_GRACE_MINUTES", 90);
  const silenceHours = minutes("STALL_SILENCE_HOURS", 14);
  const now = Date.now();

  const overdue = await supabaseServerAdminRequest<QueueRow[]>(
    "/rest/v1/social_publish_queue?status=eq.queued&select=id,title,scheduled_at,status&order=scheduled_at.asc&limit=20",
  );
  const lateRows = overdue.filter((row) => Date.parse(row.scheduled_at) < now - graceMinutes * 60_000);

  const recent = await supabaseServerAdminRequest<PublishedRow[]>(
    "/rest/v1/social_publish_queue?status=eq.published&select=published_at&order=published_at.desc&limit=1",
  );
  const lastPublishedAt = recent[0]?.published_at ? Date.parse(recent[0].published_at) : 0;
  const silenceMs = lastPublishedAt ? now - lastPublishedAt : Number.POSITIVE_INFINITY;

  const stalled = lateRows.length > 0 || silenceMs > silenceHours * 3_600_000;
  console.log("[publish-stall-guard] " + JSON.stringify({
    checkedAt: new Date(now).toISOString(),
    graceMinutes,
    silenceHours,
    lateRows: lateRows.map((row) => ({ id: row.id, title: row.title, scheduledAt: row.scheduled_at })),
    lastPublishedAt: lastPublishedAt ? new Date(lastPublishedAt).toISOString() : null,
    hoursSincePublish: Number.isFinite(silenceMs) ? Math.round(silenceMs / 3_600_000 * 10) / 10 : null,
    stalled,
  }));

  if (!stalled) return;

  const token = process.env.GITHUB_DISPATCH_TOKEN?.trim();
  if (token) {
    const response = await fetch("https://api.github.com/repos/zikrmediaofficial-Main/Zikr/actions/workflows/447531017/dispatches", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { operation: "publish_queue" } }),
      signal: AbortSignal.timeout(20_000),
    });
    console.log("[publish-stall-guard] self-heal dispatch HTTP " + response.status);
  } else {
    console.log("[publish-stall-guard] no dispatch token configured; reporting the stall only.");
  }

  console.error("[publish-stall-guard] STALL: " + lateRows.length + " row(s) overdue by more than " + graceMinutes
    + " minutes, and the last publish was " + (Number.isFinite(silenceMs) ? Math.round(silenceMs / 3_600_000 * 10) / 10 + " hours ago" : "never recorded") + ".");
  process.exitCode = 1;
}

main().catch((error) => {
  console.error("[publish-stall-guard] Failed to run:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
