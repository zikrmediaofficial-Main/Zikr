export type QueueAlertDelivery = {
  delivered_at: string | null;
  webhook_sent: boolean;
  email_sent: boolean;
  /** The ledger payload; it carries the issue-channel result, which has no column. */
  payload?: Record<string, unknown> | null;
};

export type QueueAlertChannel = "webhook" | "email" | "issue";

export type QueueAlertConfiguredChannels = {
  webhookConfigured: boolean;
  emailConfigured: boolean;
  /**
   * The GitHub-issue channel needs no secret beyond the workflow's own token, so
   * in Actions it is configured whenever a token and repository are present.
   */
  issueConfigured?: boolean;
};

/**
 * The issue channel has no ledger column: its result is recorded inside the
 * delivery payload, so a delivered issue is not commented on again on every run.
 */
export function issueAlertDelivered(delivery: QueueAlertDelivery | null | undefined): boolean {
  return delivery?.payload?.issueSent === true;
}

export const QUEUE_ALERT_RETRY_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
export const QUEUE_ALERT_FAILURE_PAGE_SIZE = 50;
export const MAX_QUEUE_ALERT_FAILURE_ROWS = 500;

/**
 * Revisit recent failures so a transient delivery outage or an interrupted
 * worker run does not permanently lose an alert. The delivery ledger prevents
 * successful notifications from being sent twice.
 */
export function getQueueAlertRetrySince(runStartedAt: string): string {
  const startedAt = Date.parse(runStartedAt);
  if (!Number.isFinite(startedAt)) {
    throw new TypeError("Queue alert run start must be a valid timestamp.");
  }

  return new Date(startedAt - QUEUE_ALERT_RETRY_LOOKBACK_MS).toISOString();
}

/**
 * Older worker versions set delivered_at after either channel succeeded.
 * Treat that timestamp as complete only when every channel configured now has
 * a recorded success; this lets legacy partial deliveries resume safely.
 */
export function shouldSkipQueueAlertDelivery(
  delivery: QueueAlertDelivery | null | undefined,
  channels: QueueAlertConfiguredChannels,
): boolean {
  if (!delivery?.delivered_at) return false;

  return (
    (!channels.webhookConfigured || delivery.webhook_sent) &&
    (!channels.emailConfigured || delivery.email_sent) &&
    (!channels.issueConfigured || issueAlertDelivered(delivery))
  );
}

export function shouldSendQueueAlertChannel(
  delivery: QueueAlertDelivery | null | undefined,
  channel: QueueAlertChannel,
): boolean {
  if (channel === "webhook") return delivery?.webhook_sent !== true;
  if (channel === "email") return delivery?.email_sent !== true;
  return !issueAlertDelivered(delivery);
}

export function isQueueAlertDeliveryComplete(input: QueueAlertConfiguredChannels & {
  webhookSent: boolean;
  emailSent: boolean;
  issueSent?: boolean;
}): boolean {
  const hasConfiguredChannel = Boolean(input.webhookConfigured || input.emailConfigured || input.issueConfigured);
  return (
    hasConfiguredChannel &&
    (!input.webhookConfigured || input.webhookSent) &&
    (!input.emailConfigured || input.emailSent) &&
    (!input.issueConfigured || input.issueSent === true)
  );
}
