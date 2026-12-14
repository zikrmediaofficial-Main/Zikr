/**
 * Fails loudly when publishing goes quiet.
 *
 * Publishing is drained by two triggers: the publisher's own GitHub schedule,
 * which GitHub delivers far less often than its cron asks, and the app's
 * five-minute external trigger. If both stop, nothing announces it and the
 * channel simply stops posting. This guard reads the queue itself: a row that
 * has been due for more than STALL_GRACE_MINUTES and is still queued, or a
 * queue with no publish in STALL_SILENCE_HOURS, is a stall.
 *
 * On a stall it alerts on the same webhook and email the queue alerts already
 * use, asks for one publisher run as a self-heal, and exits non-zero so the
 * failed run is visible in Actions too. It never publishes anything itself.
 */
import { pathToFileURL } from "node:url";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";

type QueueRow = { id: string; title: string | null; scheduled_at: string };
type PublishedRow = { published_at: string | null };

export type StallInput = {
  queued: Array<{ id: string; scheduled_at: string; title?: string | null }>;
  now: number;
  graceMinutes: number;
  silenceHours: number;
  lastPublishedAt: number;
};

/**
 * The rule, kept separate from the I/O so it can be tested: a row that has been
 * due for longer than the grace period is a stall, and a queue that has not
 * published anything for longer than the silence window is a stall too. An
 * empty queue is never a stall: there is nothing to publish.
 */
export function evaluateStall(input: StallInput) {
  const lateRows = input.queued.filter(
    (row) => Date.parse(row.scheduled_at) < input.now - input.graceMinutes * 60_000,
  );
  const silenceMs = input.lastPublishedAt ? input.now - input.lastPublishedAt : Number.POSITIVE_INFINITY;
  const silentQueue = input.queued.length > 0 && silenceMs > input.silenceHours * 3_600_000;
  return { lateRows, silenceMs, stalled: lateRows.length > 0 || silentQueue };
}

function configured(value: string | undefined) {
  return value?.trim() || null;
}

function positive(name: string, fallback: number) {
  const value = Number(process.env[name] ?? "");
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

// Zero is a meaningful grace period (everything due counts as late), so this
// parser accepts it where positive() would fall back to the default.
function nonNegative(name: string, fallback: number) {
  const raw = (process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

async function sendWebhook(payload: Record<string, unknown>) {
  const url = configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_URL) ?? configured(process.env.ADMIN_ALERT_WEBHOOK_URL);
  if (!url) return "webhook: not configured";
  const secret = configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_SECRET) ?? configured(process.env.WEBHOOK_SECRET);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Zikr-Stall-Guard/1.0",
        ...(secret ? { "X-Zikr-Alert-Secret": secret } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    return "webhook: HTTP " + response.status;
  } catch (error) {
    return "webhook: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

async function sendEmail(subject: string, text: string) {
  const apiKey = configured(process.env.RESEND_API_KEY);
  const to = configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_TO) ?? configured(process.env.ADMIN_ALERT_EMAIL_TO);
  const from = configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_FROM) ?? configured(process.env.RESEND_FROM_EMAIL);
  if (!apiKey || !to || !from) return "email: not configured";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: to.split(",").map((item) => item.trim()).filter(Boolean), subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    return "email: HTTP " + response.status;
  } catch (error) {
    return "email: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

const STALL_TITLE_PREFIX = "STALL: publishing stopped";

function githubEnv() {
  const token = configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_TOKEN);
  const repo = configured(process.env.GITHUB_REPOSITORY);
  return token && repo ? { token, repo } : null;
}

async function githubFetch(path: string, init: RequestInit = {}) {
  const env = githubEnv();
  if (!env) return null;
  const response = await fetch("https://api.github.com/repos/" + env.repo + path, {
    ...init,
    headers: {
      Authorization: "Bearer " + env.token,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(path + " returned HTTP " + response.status);
  return response;
}

/**
 * One issue, not one per hour: reuse the open STALL issue and comment on it.
 * The workflow's own GITHUB_TOKEN opens it, so no extra secret is needed.
 */
export async function openOrUpdateStallIssue(title: string, body: string) {
  const env = githubEnv();
  if (!env) return "issue: no GitHub token or repository in the environment";
  try {
    const listing = await githubFetch("/issues?state=open&per_page=100&sort=created&direction=desc");
    const open = listing ? ((await listing.json()) as Array<{ number: number; title: string }>) : [];
    const existing = open.find((issue) => issue.title.startsWith(STALL_TITLE_PREFIX));
    if (existing) {
      await githubFetch("/issues/" + existing.number + "/comments", { method: "POST", body: JSON.stringify({ body }) });
      return "issue: commented on #" + existing.number;
    }
    const created = await githubFetch("/issues", { method: "POST", body: JSON.stringify({ title, body }) });
    const issue = created ? ((await created.json()) as { number?: number }) : {};
    return "issue: opened #" + (issue.number ?? "?");
  } catch (error) {
    return "issue: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

/** A green check closes the STALL issue, so the next stall opens a fresh one. */
export async function closeStallIssues(comment: string) {
  const env = githubEnv();
  if (!env) return "issue: no GitHub token or repository in the environment";
  try {
    const listing = await githubFetch("/issues?state=open&per_page=100&sort=created&direction=desc");
    const open = listing ? ((await listing.json()) as Array<{ number: number; title: string }>) : [];
    const stalls = open.filter((issue) => issue.title.startsWith(STALL_TITLE_PREFIX));
    for (const issue of stalls) {
      await githubFetch("/issues/" + issue.number + "/comments", { method: "POST", body: JSON.stringify({ body: comment }) });
      await githubFetch("/issues/" + issue.number, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
    }
    return stalls.length ? "issue: closed #" + stalls.map((issue) => issue.number).join(", #") : "issue: none open";
  } catch (error) {
    return "issue: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

async function requestPublisherRun() {
  const token = configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_DISPATCH_TOKEN);
  if (!token) return "self-heal: no token configured";
  try {
    const response = await fetch("https://api.github.com/repos/zikrmediaofficial-Main/Zikr/actions/workflows/447531017/dispatches", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { operation: "publish_queue" } }),
      signal: AbortSignal.timeout(20_000),
    });
    return "self-heal: HTTP " + response.status;
  } catch (error) {
    return "self-heal: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

async function main() {
  const graceMinutes = nonNegative("STALL_GRACE_MINUTES", 90);
  const silenceHours = positive("STALL_SILENCE_HOURS", 14);
  const now = Date.now();

  const queued = await supabaseServerAdminRequest<QueueRow[]>(
    "/rest/v1/social_publish_queue?status=eq.queued&select=id,title,scheduled_at&order=scheduled_at.asc&limit=20",
  );
  const recent = await supabaseServerAdminRequest<PublishedRow[]>(
    "/rest/v1/social_publish_queue?status=eq.published&select=published_at&order=published_at.desc&limit=1",
  );
  const lastPublishedAt = recent[0]?.published_at ? Date.parse(recent[0].published_at) : 0;
  const { lateRows, silenceMs, stalled } = evaluateStall({ queued, now, graceMinutes, silenceHours, lastPublishedAt });
  const hoursSincePublish = Number.isFinite(silenceMs) ? Math.round((silenceMs / 3_600_000) * 10) / 10 : null;

  const channels = {
    webhook: Boolean(configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_URL) ?? configured(process.env.ADMIN_ALERT_WEBHOOK_URL)),
    email: Boolean(
      configured(process.env.RESEND_API_KEY)
      && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_TO) ?? configured(process.env.ADMIN_ALERT_EMAIL_TO))
      && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_FROM) ?? configured(process.env.RESEND_FROM_EMAIL)),
    ),
    selfHealToken: Boolean(configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_DISPATCH_TOKEN)),
  };
  const report = {
    checkedAt: new Date(now).toISOString(),
    graceMinutes,
    silenceHours,
    queuedRows: queued.length,
    lateRows: lateRows.map((row) => ({ id: row.id, title: row.title, scheduledAt: row.scheduled_at })),
    lastPublishedAt: lastPublishedAt ? new Date(lastPublishedAt).toISOString() : null,
    hoursSincePublish,
    channels,
    stalled,
  };
  console.log("[publish-stall-guard] " + JSON.stringify(report));
  if (!stalled) {
    const closed = await closeStallIssues(
      "No stall at " + report.checkedAt + ": " + queued.length + " row(s) queued, none overdue, last publish "
      + (report.lastPublishedAt ?? "never recorded") + ". Closing.",
    );
    console.log("[publish-stall-guard] " + closed);
    return;
  }

  const reason = lateRows.length > 0
    ? lateRows.length + " queue row(s) overdue by more than " + graceMinutes + " minutes"
    : "no publish in " + (hoursSincePublish ?? "an unknown number of") + " hours";
  const lines = [
    "ZIKR publishing has stalled: " + reason + ".",
    "",
    "Last publish: " + (report.lastPublishedAt ?? "never recorded"),
    "Queued rows: " + queued.length + (lateRows.length ? " (" + lateRows.length + " overdue)" : ""),
    ...lateRows.map((row) => "  - " + row.scheduled_at + "  " + (row.title ?? row.id)),
    "",
    "A publisher run has been requested. If the queue is still stalled at the next hourly check, publishing is down and needs a look.",
  ];
  const dryRun = (process.env.STALL_ALERT_DRY_RUN ?? "").trim().toLowerCase() === "true";
  // Proves the alarm without touching production: the issue opens, nothing is sent and no
  // publisher run is requested. The next green guard run closes the issue by itself, so the
  // test leaves nothing behind.
  const issueOnly = (process.env.STALL_ALERT_ISSUE_ONLY ?? "").trim().toLowerCase() === "true";
  const issueTitle = STALL_TITLE_PREFIX + " (" + (lateRows[0]?.id ?? "no overdue row") + ")";
  const issueBody = [
    "The publish stall guard found publishing stopped at " + report.checkedAt + ".",
    "",
    "```json",
    JSON.stringify(report, null, 2),
    "```",
    "",
    "- Reason: " + reason,
    "- Last publish: " + (report.lastPublishedAt ?? "never recorded"),
    "- Queued rows: " + queued.length,
    ...lateRows.map((row) => "- Overdue row `" + row.id + "` was due at " + row.scheduled_at + (row.title ? " (" + row.title + ")" : "")),
    "",
    "One publisher run has been requested. This issue closes itself on the next green guard run.",
  ].join("\n");

  const [webhookResult, emailResult, dispatchResult] = dryRun || issueOnly
    ? [
        "webhook: " + (issueOnly ? "issue-only run, not sent" : configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_URL) ?? configured(process.env.ADMIN_ALERT_WEBHOOK_URL) ? "configured (dry run, not sent)" : "not configured"),
        "email: " + (configured(process.env.RESEND_API_KEY) && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_TO) ?? configured(process.env.ADMIN_ALERT_EMAIL_TO)) && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_FROM) ?? configured(process.env.RESEND_FROM_EMAIL)) ? "configured (dry run, not sent)" : "not configured"),
        "self-heal: " + (issueOnly ? "issue-only run, not dispatched" : (configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_DISPATCH_TOKEN)) ? "token present (dry run, not dispatched)" : "no token configured"),
      ]
    : await Promise.all([
        sendWebhook({ event: "publish_stall", reason, ...report }),
        sendEmail("[ZIKR] Publishing stalled: " + reason, lines.join("\n")),
        requestPublisherRun(),
      ]);
  const issueResult = dryRun && !issueOnly
    ? "issue: dry run, not opened"
    : await openOrUpdateStallIssue(issueTitle, issueBody);
  console.log("[publish-stall-guard] " + [webhookResult, emailResult, dispatchResult, issueResult].join(" | "));
  console.error("[publish-stall-guard] STALL: " + reason + ".");
  process.exitCode = 1;
}

// Only run when executed directly: the test imports evaluateStall and must not
// touch the database or the network.
const directRun = process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false;
if (directRun) {
  main().catch((error) => {
    console.error("[publish-stall-guard] Failed to run:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
