import { createHash } from "node:crypto";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { githubIssueChannelAvailable, openOrUpdateIssue } from "./github-issue-channel";
import {
  getQueueAlertRetrySince,
  issueAlertDelivered,
  MAX_QUEUE_ALERT_FAILURE_ROWS,
  QUEUE_ALERT_FAILURE_PAGE_SIZE,
  isQueueAlertDeliveryComplete,
  shouldSendQueueAlertChannel,
  shouldSkipQueueAlertDelivery,
  type QueueAlertDelivery,
} from "./queue-alert-contract";

const ISSUE_TITLE_PREFIX = "QUEUE FAILURES:";

type QueueName = "video" | "social";
type FailedQueueRow = { id: string; title?: string | null; error_message?: string | null; updated_at: string };
type DeliveryRow = { alert_key: string } & QueueAlertDelivery;

type QueueAlert = {
  queue: QueueName;
  title: string;
  rows: FailedQueueRow[];
  alertKey: string;
};

function configured(value: string | undefined) {
  return value?.trim() || null;
}

function hasWebhookConfiguration() {
  return Boolean(
    configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_URL) ??
    configured(process.env.ADMIN_ALERT_WEBHOOK_URL)
  );
}

function hasEmailConfiguration() {
  const apiKey = configured(process.env.RESEND_API_KEY);
  const to = configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_TO) ?? configured(process.env.ADMIN_ALERT_EMAIL_TO);
  const from = configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_FROM) ?? configured(process.env.RESEND_FROM_EMAIL);
  return Boolean(apiKey && to && from);
}

/**
 * The issue channel needs no secret beyond the workflow's own token. Before this
 * existed, an unset webhook and an unset email pair meant a failed video was
 * reported to nobody: the run logged one line and ended green.
 */
function hasIssueConfiguration() {
  return githubIssueChannelAvailable();
}

function issueBody(alert: QueueAlert, runStartedAt: string) {
  const queueLabel = alert.queue === "video" ? "توليد الفيديو" : "النشر الاجتماعي";
  const rows = alert.rows
    .slice(0, 20)
    .map((row) => "- `" + row.id + "` " + (row.title || "(no title)") + " — " + (row.error_message || "no error message") + " (updated " + row.updated_at + ")");
  return [
    "Queue **" + queueLabel + "** (`" + alert.queue + "`) has " + alert.rows.length + " failed item(s).",
    "",
    "Worker run started: " + runStartedAt,
    "Alert written: " + new Date().toISOString(),
    "",
    ...rows,
    "",
    "This issue is the alert channel itself. It is commented on, not reopened, while the same queue keeps failing.",
  ].join("\n");
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

function makeAlertKey(queue: QueueName, rows: FailedQueueRow[]) {
  const source = `${queue}:${rows.map((row) => `${row.id}:${row.updated_at}`).sort().join("|")}`;
  return createHash("sha256").update(source).digest("hex");
}

async function sendWebhook(payload: Record<string, unknown>) {
  const url = configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_URL) ?? configured(process.env.ADMIN_ALERT_WEBHOOK_URL);
  if (!url) return { configured: false, sent: false };
  const secret = configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_SECRET) ?? configured(process.env.WEBHOOK_SECRET);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Zikr-Queue-Alert/1.0",
      ...(secret ? { "X-Zikr-Alert-Secret": secret } : {}),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Webhook returned HTTP ${response.status}`);
  return { configured: true, sent: true };
}

async function sendEmail(subject: string, text: string, html: string) {
  const apiKey = configured(process.env.RESEND_API_KEY);
  const to = configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_TO) ?? configured(process.env.ADMIN_ALERT_EMAIL_TO);
  const from = configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_FROM) ?? configured(process.env.RESEND_FROM_EMAIL);
  if (!apiKey || !to || !from) return { configured: false, sent: false };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: to.split(",").map((item) => item.trim()).filter(Boolean), subject, text, html }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
  return { configured: true, sent: true };
}

async function adminAlertsEnabled() {
  const rows = await supabaseServerAdminRequest<Array<{ value: unknown }>>(
    "/rest/v1/admin_settings?key=eq.admin_alerts_enabled&select=value&limit=1",
  );
  if (!Array.isArray(rows)) {
    throw new Error("Unable to verify the admin queue-alert setting.");
  }
  if (rows.length === 0) return true;

  const value = rows[0]?.value;
  if (value === false || value === "false") return false;
  if (value === true || value === "true") return true;
  throw new Error("The admin queue-alert setting has an invalid value; refusing outbound delivery.");
}

async function loadQueueFailures(queue: QueueName, since: string, until: string): Promise<FailedQueueRow[]> {
  const table = queue === "video" ? "video_generation_requests" : "social_publish_queue";
  const rows: FailedQueueRow[] = [];

  // Keep the scan bounded, but do not silently alert on only the first 50
  // failures from a seven-day retry window.
  for (let offset = 0; offset <= MAX_QUEUE_ALERT_FAILURE_ROWS; offset += QUEUE_ALERT_FAILURE_PAGE_SIZE) {
    const page = await supabaseServerAdminRequest<FailedQueueRow[]>(
      `/rest/v1/${table}?status=eq.failed&updated_at=gte.${encodeURIComponent(since)}&updated_at=lte.${encodeURIComponent(until)}&select=id,title,error_message,updated_at&order=updated_at.asc,id.asc&limit=${QUEUE_ALERT_FAILURE_PAGE_SIZE}&offset=${offset}`,
    );
    if (!Array.isArray(page)) {
      throw new Error(
        `Queue alert ${queue} failure inventory returned an invalid page; refusing to send an incomplete alert.`,
      );
    }
    const currentPage = page;
    if (offset === MAX_QUEUE_ALERT_FAILURE_ROWS && currentPage.length > 0) {
      throw new Error(
        `Queue alert ${queue} failure inventory exceeded ${MAX_QUEUE_ALERT_FAILURE_ROWS} rows; refusing to send an incomplete alert.`,
      );
    }
    rows.push(...currentPage);
    if (currentPage.length < QUEUE_ALERT_FAILURE_PAGE_SIZE) return rows;
  }

  throw new Error(
    `Queue alert ${queue} failure inventory exceeded ${MAX_QUEUE_ALERT_FAILURE_ROWS} rows; refusing to send an incomplete alert.`,
  );
}

async function loadFailures(runStartedAt: string): Promise<QueueAlert[]> {
  const since = getQueueAlertRetrySince(runStartedAt);
  const until = new Date(Date.parse(runStartedAt)).toISOString();
  const [video, social] = await Promise.all([
    loadQueueFailures("video", since, until),
    loadQueueFailures("social", since, until),
  ]);
  return ([
    { queue: "video" as const, title: "فشل جديد في طابور توليد الفيديو", rows: video },
    { queue: "social" as const, title: "فشل جديد في طابور النشر الاجتماعي", rows: social },
  ] as const)
    .filter((item) => item.rows.length > 0)
    .map((item) => ({ ...item, alertKey: makeAlertKey(item.queue, item.rows) }));
}

function buildPayload(alert: QueueAlert, runStartedAt: string) {
  const queueLabel = alert.queue === "video" ? "توليد الفيديو" : "النشر الاجتماعي";
  const lines = alert.rows.slice(0, 10).map((row) => `- ${row.title || row.id}: ${row.error_message || "سبب الفشل غير متاح"}`);
  const text = [`فشل جديد في طابور ${queueLabel}.`, `عدد العناصر: ${alert.rows.length}`, `بدأت المعالجة: ${runStartedAt}`, ...lines].join("\n");
  return {
    text,
    html: `<h2>فشل جديد في طابور ${escapeHtml(queueLabel)}</h2><p>عدد العناصر: ${alert.rows.length}</p><ul>${lines.map((line) => `<li>${escapeHtml(line.slice(2))}</li>`).join("")}</ul>`,
    payload: {
      event: "zikr.queue.failure",
      queue: alert.queue,
      title: alert.title,
      failedCount: alert.rows.length,
      items: alert.rows.slice(0, 20).map((row) => ({ id: row.id, title: row.title ?? null, error: row.error_message ?? null, updatedAt: row.updated_at })),
      occurredAt: new Date().toISOString(),
      runStartedAt,
      source: "github-actions-background-worker",
    },
  };
}

export async function notifyNewQueueFailures(runStartedAt: string) {
  if (!(await adminAlertsEnabled())) {
    console.log("[queue-alerts] Admin alerts are disabled.");
    return { alerts: 0, delivered: 0 };
  }

  const alerts = await loadFailures(runStartedAt);
  let delivered = 0;
  const deliveryChannels = {
    webhookConfigured: hasWebhookConfiguration(),
    emailConfigured: hasEmailConfiguration(),
    issueConfigured: hasIssueConfiguration(),
  };
  if (!deliveryChannels.webhookConfigured && !deliveryChannels.emailConfigured && !deliveryChannels.issueConfigured) {
    console.log("[queue-alerts] No delivery channel is configured; no outbound alert was sent.");
    return { alerts: 0, delivered: 0 };
  }
  for (const alert of alerts) {
    const existing = await supabaseServerAdminRequest<DeliveryRow[]>(
      "/rest/v1/admin_queue_alert_deliveries?alert_key=eq." + encodeURIComponent(alert.alertKey) + "&select=alert_key,delivered_at,webhook_sent,email_sent,payload&limit=1",
    ).catch((error) => {
      console.error(
        `[queue-alerts] Delivery ledger lookup failed for ${alert.queue}:`,
        error instanceof Error ? error.message : String(error),
      );
      return null;
    });
    if (!existing) continue;
    const delivery = existing[0] ?? null;
    if (shouldSkipQueueAlertDelivery(delivery, deliveryChannels)) continue;

    const message = buildPayload(alert, runStartedAt);
    let webhookResult = delivery?.webhook_sent
      ? { configured: true, sent: true }
      : { configured: false, sent: false };
    let emailResult = delivery?.email_sent
      ? { configured: true, sent: true }
      : { configured: false, sent: false };
    let issueResult = issueAlertDelivered(delivery)
      ? { configured: true, sent: true, detail: "issue: already delivered" }
      : { configured: false, sent: false, detail: "issue: not configured" };
    let lastError: string | null = null;

    if (shouldSendQueueAlertChannel(delivery, "webhook")) {
      try {
        webhookResult = await sendWebhook(message.payload);
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        console.error(`[queue-alerts] Webhook failed for ${alert.queue}: ${lastError}`);
      }
    }
    if (shouldSendQueueAlertChannel(delivery, "email")) {
      try {
        emailResult = await sendEmail(alert.title, message.text, message.html);
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        console.error(`[queue-alerts] Email failed for ${alert.queue}: ${lastError}`);
      }
    }

    if (shouldSendQueueAlertChannel(delivery, "issue")) {
      try {
        issueResult = await openOrUpdateIssue({
          titlePrefix: ISSUE_TITLE_PREFIX + " " + alert.queue,
          title: ISSUE_TITLE_PREFIX + " " + alert.queue + " — " + alert.title,
          body: issueBody(alert, runStartedAt),
        });
        if (!issueResult.sent) lastError = issueResult.detail;
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        console.error(`[queue-alerts] Issue channel failed for ${alert.queue}: ${lastError}`);
      }
    }

    const webhookSent = webhookResult.sent;
    const emailSent = emailResult.sent;
    const issueSent = issueResult.sent;
    const deliveredAt = isQueueAlertDeliveryComplete({
      webhookConfigured: deliveryChannels.webhookConfigured,
      webhookSent,
      emailConfigured: deliveryChannels.emailConfigured,
      emailSent,
      issueConfigured: deliveryChannels.issueConfigured,
      issueSent,
    }) ? new Date().toISOString() : null;
    await supabaseServerAdminRequest("/rest/v1/admin_queue_alert_deliveries?on_conflict=alert_key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        alert_key: alert.alertKey,
        queue_name: alert.queue,
        failed_count: alert.rows.length,
        webhook_sent: webhookSent,
        email_sent: emailSent,
        delivered_at: deliveredAt,
        last_error: lastError,
        payload: { ...message.payload, issueSent },
        updated_at: new Date().toISOString(),
      }),
    });
    if (deliveredAt) delivered += 1;
    console.log(`[queue-alerts] ${alert.queue}: webhook=${webhookSent} email=${emailSent} issue=${issueSent} failedItems=${alert.rows.length}`);
  }
  return { alerts: alerts.length, delivered };
}

/**
 * Force one alert through every configured channel.
 *
 * A channel that has never carried a message is not a channel. This sends a
 * synthetic queue failure through the webhook, the email provider and the issue
 * channel, and reports what each one actually answered, so a dispatch is the
 * proof rather than a reading of the code. It writes no delivery ledger row:
 * the self-test must not make a real failure look already delivered.
 */
export async function sendAlertSelfTest() {
  const stamp = new Date().toISOString();
  const results: Array<{ channel: string; configured: boolean; sent: boolean; detail: string }> = [];
  const payload = {
    event: "zikr.queue.failure.selftest",
    queue: "video",
    title: "Alert channel self-test",
    failedCount: 1,
    items: [{ id: "self-test", title: "Alert channel self-test", error: "Forced alert; no video failed.", updatedAt: stamp }],
    occurredAt: stamp,
    source: "alert-self-test",
  };
  const text = [
    "ZIKR alert channel self-test.",
    "This is a forced alert sent to prove the channel carries a message. No video failed.",
    "Sent: " + stamp,
  ].join("\n");

  if (hasWebhookConfiguration()) {
    try {
      const result = await sendWebhook(payload);
      results.push({ channel: "webhook", configured: true, sent: result.sent, detail: result.sent ? "webhook: HTTP ok" : "webhook: not sent" });
    } catch (error) {
      results.push({ channel: "webhook", configured: true, sent: false, detail: "webhook: failed (" + (error instanceof Error ? error.message : String(error)) + ")" });
    }
  } else {
    results.push({ channel: "webhook", configured: false, sent: false, detail: "webhook: not configured" });
  }

  if (hasEmailConfiguration()) {
    try {
      const result = await sendEmail("ZIKR alert channel self-test", text, `<p>${escapeHtml(text)}</p>`);
      results.push({ channel: "email", configured: true, sent: result.sent, detail: result.sent ? "email: HTTP ok" : "email: not sent" });
    } catch (error) {
      results.push({ channel: "email", configured: true, sent: false, detail: "email: failed (" + (error instanceof Error ? error.message : String(error)) + ")" });
    }
  } else {
    results.push({ channel: "email", configured: false, sent: false, detail: "email: not configured" });
  }

  const issue = await openOrUpdateIssue({
    titlePrefix: ISSUE_TITLE_PREFIX + " self-test",
    title: ISSUE_TITLE_PREFIX + " self-test — forced alert from a dispatched run",
    body: [
      "Forced alert from the alert-channel self-test.",
      "",
      "No queue failed. This issue exists to prove the channel carries a message end to end.",
      "",
      "Sent: " + stamp,
    ].join("\n"),
  });
  results.push({ channel: "issue", ...issue });

  return { at: stamp, results };
}
