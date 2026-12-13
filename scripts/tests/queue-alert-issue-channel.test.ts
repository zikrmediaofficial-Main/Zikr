import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isQueueAlertDeliveryComplete,
  issueAlertDelivered,
  shouldSendQueueAlertChannel,
  shouldSkipQueueAlertDelivery,
  type QueueAlertDelivery,
} from "../jobs/queue-alert-contract";
import { githubIssueChannelAvailable } from "../jobs/github-issue-channel";

// The issue channel records its result inside the delivery payload, because the
// ledger has no issue column. A delivered issue must therefore read as delivered.
const issueDelivered: QueueAlertDelivery = {
  delivered_at: "2026-12-12T18:00:00.000Z",
  webhook_sent: false,
  email_sent: false,
  payload: { issueSent: true },
};
const issuePending: QueueAlertDelivery = {
  delivered_at: null,
  webhook_sent: false,
  email_sent: false,
  payload: { issueSent: false },
};

assert.equal(issueAlertDelivered(issueDelivered), true);
assert.equal(issueAlertDelivered(issuePending), false);
assert.equal(issueAlertDelivered(null), false);
// A payload written before this channel existed says nothing, which is not a delivery.
assert.equal(issueAlertDelivered({ delivered_at: null, webhook_sent: false, email_sent: false }), false);

// The issue alone is enough to complete a delivery when it is the only channel.
assert.equal(
  isQueueAlertDeliveryComplete({
    webhookConfigured: false,
    emailConfigured: false,
    issueConfigured: true,
    webhookSent: false,
    emailSent: false,
    issueSent: true,
  }),
  true,
);
assert.equal(
  isQueueAlertDeliveryComplete({
    webhookConfigured: false,
    emailConfigured: false,
    issueConfigured: true,
    webhookSent: false,
    emailSent: false,
    issueSent: false,
  }),
  false,
);
// No configured channel is never a complete delivery, however many flags are set.
assert.equal(
  isQueueAlertDeliveryComplete({ webhookConfigured: false, emailConfigured: false, webhookSent: true, emailSent: true }),
  false,
);
// Adding the issue channel must not change the verdict for a webhook-and-email delivery.
assert.equal(
  isQueueAlertDeliveryComplete({ webhookConfigured: true, emailConfigured: true, webhookSent: true, emailSent: true }),
  true,
);

const issueOnly = { webhookConfigured: false, emailConfigured: false, issueConfigured: true };
assert.equal(shouldSkipQueueAlertDelivery(issueDelivered, issueOnly), true);
assert.equal(shouldSkipQueueAlertDelivery(issuePending, issueOnly), false);
assert.equal(shouldSendQueueAlertChannel(issueDelivered, "issue"), false);
assert.equal(shouldSendQueueAlertChannel(issuePending, "issue"), true);
assert.equal(shouldSendQueueAlertChannel(null, "issue"), true);
// A ledger row from before the issue channel existed must still send the issue once.
assert.equal(
  shouldSkipQueueAlertDelivery({ delivered_at: "2026-12-11T00:00:00.000Z", webhook_sent: true, email_sent: true }, issueOnly),
  false,
);

// The channel is available exactly when a workflow token and repository are present.
const savedToken = process.env.GITHUB_TOKEN;
const savedRepo = process.env.GITHUB_REPOSITORY;
const savedGhToken = process.env.GH_TOKEN;
try {
  delete process.env.GITHUB_TOKEN;
  delete process.env.GH_TOKEN;
  delete process.env.GITHUB_REPOSITORY;
  assert.equal(githubIssueChannelAvailable(), false);
  process.env.GITHUB_REPOSITORY = "zikrmediaofficial-Main/Zikr";
  assert.equal(githubIssueChannelAvailable(), false, "a repository without a token cannot open an issue");
  process.env.GITHUB_TOKEN = "test-token";
  assert.equal(githubIssueChannelAvailable(), true);
} finally {
  if (savedToken === undefined) delete process.env.GITHUB_TOKEN; else process.env.GITHUB_TOKEN = savedToken;
  if (savedRepo === undefined) delete process.env.GITHUB_REPOSITORY; else process.env.GITHUB_REPOSITORY = savedRepo;
  if (savedGhToken === undefined) delete process.env.GH_TOKEN; else process.env.GH_TOKEN = savedGhToken;
}

// The worker workflow must grant issues: write and must offer the proof dispatch,
// or the channel exists in code and cannot deliver in production.
const workflow = readFileSync(new URL("../../.github/workflows/generate-ai-video.yml", import.meta.url), "utf8");
assert.match(workflow, /issues: write/, "the worker workflow must grant issues: write");
assert.match(workflow, /alert_self_test/, "the worker workflow must expose the self-test dispatch input");
assert.match(workflow, /scripts\/alert-self-test\.ts/, "the self-test step must run the self-test script");

// The queue-failure alert must actually call the channel, not only define it.
const alerts = readFileSync(new URL("../jobs/admin-queue-alerts.ts", import.meta.url), "utf8");
assert.match(alerts, /openOrUpdateIssue\(/, "the queue-failure alert must send on the issue channel");
assert.match(alerts, /issueConfigured/, "the issue channel must count as a configured channel");
assert.doesNotMatch(
  alerts,
  /if \(!deliveryChannels\.webhookConfigured && !deliveryChannels\.emailConfigured\) \{\s*console\.log\(\"\[queue-alerts\] No delivery channel/,
  "the early return must not ignore the issue channel",
);

console.log("queue-alert issue channel: all assertions passed");
