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
 *
 * It also alerts on the first publish attempt whose platform rejected the stored
 * credential: invalid_grant, an expired page token, a 401. Those are the
 * failures that do not heal on their own. The publisher retries, gets the same
 * answer, and every run reports success while nothing publishes, which is how a
 * dead YouTube token went unnoticed for hours on 2026-12-16. A transient error
 * (a timeout, a 502, a rate limit) deliberately does not alert: it usually
 * clears on the next attempt, and an alarm that fires on it is an alarm people
 * turn off. Everything that is not auth-class stays under the stall rule below.
 */
import { pathToFileURL } from "node:url";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { isAuthBlocked, type SocialPlatform } from "../../src/features/social/services/platform-availability";
import { describeRetiredRows } from "../../src/features/social/services/queue-retirement";

type QueueRow = { id: string; title: string | null; scheduled_at: string };
type PublishedRow = { published_at: string | null };
type FailedRow = { id: string; title?: string | null; status?: string | null; updated_at?: string | null; metadata?: unknown };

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

export type AuthFailure = { rowId: string; platform: string; error: string };

/**
 * The rows whose failure is the credential, not the content.
 *
 * `platformResults` carries the error the provider actually returned, and
 * `isAuthBlocked` decides whether it is the credential. Rows written before that
 * field carried the message name the blocked platform in `authBlockedPlatforms`
 * instead, so that is the fallback; the same platform is never counted twice.
 * Everything else in a failed row - a timeout, a 5xx, a rate limit - is left out
 * on purpose and stays with the stall rule.
 */
export function findAuthClassFailures(rows: FailedRow[]): AuthFailure[] {
  const failures: AuthFailure[] = [];
  const seen = new Set<string>();
  const record = (rowId: string, platform: string, error: string) => {
    const key = rowId + "\u0000" + platform;
    if (seen.has(key)) return;
    seen.add(key);
    failures.push({ rowId, platform, error });
  };
  for (const row of rows) {
    const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {};
    const results = metadata.platformResults && typeof metadata.platformResults === "object" && !Array.isArray(metadata.platformResults)
      ? (metadata.platformResults as Record<string, unknown>)
      : {};
    for (const [platform, value] of Object.entries(results)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const result = value as { ok?: unknown; error?: unknown };
      if (result.ok === true) continue;
      const error = typeof result.error === "string" ? result.error : "";
      if (isAuthBlocked(platform as SocialPlatform, error)) record(row.id, platform, error);
    }
    const blocked = Array.isArray(metadata.authBlockedPlatforms) ? metadata.authBlockedPlatforms : [];
    for (const platform of blocked) {
      if (typeof platform === "string") record(row.id, platform, "marked auth-blocked by the publisher");
    }
  }
  return failures;
}

const REAUTH_HINTS: Record<string, string> = {
  youtube: "https://zikrmediaofficial.dpdns.org/api/admin/social/youtube/connect",
  facebook: "the admin panel's Facebook page reconnect",
  facebook_reels: "the admin panel's Facebook page reconnect",
};

export function reauthHint(platform: string) {
  return REAUTH_HINTS[platform] ?? "the admin panel's " + platform + " reconnect";
}

/** One line per platform, because the same credential fails on every row it touched. */
export function describeAuthFailures(failures: AuthFailure[]): string | null {
  if (failures.length === 0) return null;
  const errorsByPlatform = new Map<string, string[]>();
  for (const failure of failures) {
    const errors = errorsByPlatform.get(failure.platform) ?? [];
    if (failure.error && !errors.includes(failure.error)) errors.push(failure.error);
    errorsByPlatform.set(failure.platform, errors);
  }
  const parts = [...errorsByPlatform].map(([platform, errors]) =>
    platform + " rejected the stored credential" + (errors.length ? " (" + errors.slice(0, 2).join(" / ") + ")" : ""),
  );
  return parts.join(", ") + " - a retry does not fix this, the connector has to be reconnected";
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

function reconnectTargets(failures: AuthFailure[]) {
  return [...new Set(failures.map((failure) => reauthHint(failure.platform)))];
}

async function main() {
  const graceMinutes = nonNegative("STALL_GRACE_MINUTES", 90);
  const silenceHours = positive("STALL_SILENCE_HOURS", 14);
  const authLookbackHours = positive("STALL_AUTH_LOOKBACK_HOURS", 6);
  const now = Date.now();

  const queued = await supabaseServerAdminRequest<QueueRow[]>(
    "/rest/v1/social_publish_queue?status=eq.queued&select=id,title,scheduled_at&order=scheduled_at.asc&limit=20",
  );
  const recent = await supabaseServerAdminRequest<PublishedRow[]>(
    "/rest/v1/social_publish_queue?status=eq.published&select=published_at&order=published_at.desc&limit=1",
  );
  // Rows that can never publish are retired rather than left queued, and they are counted here so
  // "nothing has published in 27 hours" can never again be caused by rows that will never publish. The
  // read is caught: a failure here must not hold the stall rule back.
  let retiredRows: Array<{ id: string }> = [];
  try {
    retiredRows = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/social_publish_queue?status=eq.retired&select=id&order=updated_at.desc&limit=50",
    );
  } catch (error) {
    console.log("[publish-stall-guard] retired-row count skipped: the read did not complete ("
      + (error instanceof Error ? error.message : String(error)) + ")");
  }
  // A rejected credential shows up on the failed attempt, minutes after the attempt, instead of
  // after STALL_GRACE_MINUTES. The read is caught: a failure here is no reason to hold the stall
  // rule back, so the run continues with the stall evidence alone and says the auth read failed.
  const authSince = new Date(now - authLookbackHours * 3_600_000).toISOString();
  let failedRows: FailedRow[] = [];
  try {
    failedRows = await supabaseServerAdminRequest<FailedRow[]>(
      "/rest/v1/social_publish_queue?status=in.(failed,partial)&updated_at=gte." + encodeURIComponent(authSince)
      + "&select=id,title,status,updated_at,metadata&order=updated_at.desc&limit=20",
    );
  } catch (error) {
    console.log("[publish-stall-guard] auth check skipped: the failed-row read did not complete ("
      + (error instanceof Error ? error.message : String(error)) + ")");
  }
  const authFailures = findAuthClassFailures(failedRows);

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
    authLookbackHours,
    queuedRows: queued.length,
    retiredRows: retiredRows.length,
    lateRows: lateRows.map((row) => ({ id: row.id, title: row.title, scheduledAt: row.scheduled_at })),
    lastPublishedAt: lastPublishedAt ? new Date(lastPublishedAt).toISOString() : null,
    hoursSincePublish,
    channels,
    stalled,
    authFailures,
  };
  console.log("[publish-stall-guard] " + JSON.stringify(report));

  const stalledReason = lateRows.length > 0
    ? lateRows.length + " queue row(s) overdue by more than " + graceMinutes + " minutes"
    : stalled
      ? "no publish in " + (hoursSincePublish ?? "an unknown number of") + " hours"
      : null;
  const authReason = describeAuthFailures(authFailures);
  let reason = [stalledReason, authReason].filter((part): part is string => Boolean(part)).join("; ");

  // A forced stall exists only to prove the alarm, and it is honoured only alongside issue_only,
  // so it can never page anyone and never touches the queue. Grace minutes cannot manufacture a
  // late row, and seeding one in production would put a fake obligation in the real database, so
  // this is the only way to exercise the POST and the dedup that the alarm depends on.
  const issueOnly = (process.env.STALL_ALERT_ISSUE_ONLY ?? "").trim().toLowerCase() === "true";
  const forceStall = (process.env.STALL_ALERT_FORCE_STALL ?? "").trim().toLowerCase() === "true" && issueOnly;
  if (forceStall && !reason) {
    reason = "forced stall (STALL_ALERT_FORCE_STALL, honoured only with STALL_ALERT_ISSUE_ONLY)";
  }

  if (!reason) {
    const closed = await closeStallIssues(
      "No stall at " + report.checkedAt + ": " + queued.length + " row(s) queued, "
      + (retiredRows.length ? retiredRows.length + " retired (media missing, not waiting), " : "")
      + "none overdue, no rejected credential in the last "
      + authLookbackHours + " hours, last publish " + (report.lastPublishedAt ?? "never recorded") + ". Closing.",
    );
    console.log("[publish-stall-guard] " + closed);
    return;
  }

  const lines = [
    (stalledReason ? "ZIKR publishing has stalled: " : "ZIKR publishing needs attention: ") + reason + ".",
    "",
    "Last publish: " + (report.lastPublishedAt ?? "never recorded"),
    "Queued rows: " + queued.length + (lateRows.length ? " (" + lateRows.length + " overdue)" : ""),
    ...(describeRetiredRows(retiredRows.length) ? ["Retired rows: " + retiredRows.length + " (media missing, not waiting and will not publish)"] : []),
    ...lateRows.map((row) => "  - " + row.scheduled_at + "  " + (row.title ?? row.id)),
    ...authFailures.map((failure) => "  - " + failure.platform + " rejected the credential: " + failure.error),
    ...(authFailures.length ? ["Reconnect: " + reconnectTargets(authFailures).join(" | ")] : []),
    "",
    stalledReason
      ? "A publisher run has been requested. If the queue is still stalled at the next hourly check, publishing is down and needs a look."
      : "No publisher run was requested: a rejected credential is not fixed by a retry. Reconnect it and the next attempt will say whether it took.",
  ];
  const dryRun = (process.env.STALL_ALERT_DRY_RUN ?? "").trim().toLowerCase() === "true";
  // issueOnly is read above, next to the forced stall it guards.
  const titleDetail = lateRows[0]?.id
    ?? (authFailures[0] ? authFailures[0].platform + " credential" : "no overdue row");
  const issueTitle = STALL_TITLE_PREFIX + " (" + titleDetail + ")";
  const issueBody = [
    "The publish stall guard found publishing unhealthy at " + report.checkedAt + ".",
    "",
    "```json",
    JSON.stringify(report, null, 2),
    "```",
    "",
    "- Reason: " + reason,
    ...(forceStall ? ["", "This is a forced test of the alarm. Publishing is not known to be stalled; the next green guard run closes this issue by itself."] : []),
    "- Last publish: " + (report.lastPublishedAt ?? "never recorded"),
    "- Queued rows: " + queued.length,
    ...(retiredRows.length ? ["- Retired rows: " + retiredRows.length + " (media missing, kept for the record, not waiting and will not publish)"] : []),
    ...lateRows.map((row) => "- Overdue row `" + row.id + "` was due at " + row.scheduled_at + (row.title ? " (" + row.title + ")" : "")),
    ...authFailures.map((failure) => "- Row `" + failure.rowId + "`: " + failure.platform + " rejected the credential (" + failure.error + ")"),
    ...(authFailures.length ? ["", "Reconnect: " + reconnectTargets(authFailures).join(" | ")] : []),
    "",
    forceStall
      ? "This is a forced test of the alarm, so no publisher run was requested. This issue closes itself on the next green guard run."
      : stalledReason
        ? "One publisher run has been requested. This issue closes itself on the next green guard run."
        : "A rejected credential is not fixed by a retry, so no publisher run was requested. This issue closes itself once no attempt has failed on the credential inside the lookback window.",
  ].join("\n");

  const subject = "[ZIKR] Publishing " + (stalledReason ? "stalled: " : "needs attention: ") + reason;
  const [webhookResult, emailResult, dispatchResult] = dryRun || issueOnly
    ? [
        "webhook: " + (issueOnly ? "issue-only run, not sent" : configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_URL) ?? configured(process.env.ADMIN_ALERT_WEBHOOK_URL) ? "configured (dry run, not sent)" : "not configured"),
        "email: " + (configured(process.env.RESEND_API_KEY) && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_TO) ?? configured(process.env.ADMIN_ALERT_EMAIL_TO)) && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_FROM) ?? configured(process.env.RESEND_FROM_EMAIL)) ? "configured (dry run, not sent)" : "not configured"),
        "self-heal: " + (issueOnly ? "issue-only run, not dispatched" : (configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_DISPATCH_TOKEN)) ? "token present (dry run, not dispatched)" : "no token configured"),
      ]
    : await Promise.all([
        sendWebhook({ event: "publish_stall", reason, ...report }),
        sendEmail(subject, lines.join("\n")),
        stalledReason
          ? requestPublisherRun()
          : Promise.resolve("self-heal: not requested, a rejected credential is not fixed by a retry"),
      ]);
  const issueResult = dryRun && !issueOnly
    ? "issue: dry run, not opened"
    : await openOrUpdateStallIssue(issueTitle, issueBody);
  console.log("[publish-stall-guard] " + [webhookResult, emailResult, dispatchResult, issueResult].join(" | "));
  console.error("[publish-stall-guard] " + (stalledReason ? "STALL: " : "CREDENTIAL: ") + reason + ".");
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
