/**
 * Force one alert through every configured channel.
 *
 * Run from a dispatched worker workflow: it sends a synthetic queue failure
 * through the webhook, the email provider and the GitHub-issue channel, then
 * fails the run if any configured channel did not carry the message. A channel
 * that has never carried a message is not a channel, so this is the proof, not
 * a reading of the configuration.
 */
import { sendAlertSelfTest } from "./jobs/admin-queue-alerts";

async function main() {
  const result = await sendAlertSelfTest();
  for (const channel of result.results) {
    console.log(
      `[alert-self-test] ${channel.channel}: configured=${channel.configured} sent=${channel.sent} — ${channel.detail}`,
    );
  }
  const configured = result.results.filter((channel) => channel.configured);
  const failed = result.results.filter((channel) => channel.configured && !channel.sent);
  if (failed.length > 0) {
    console.error(
      "[alert-self-test] Configured channel(s) did not carry the alert: " + failed.map((channel) => channel.channel).join(", "),
    );
    process.exit(1);
  }
  if (configured.length === 0) {
    console.error("[alert-self-test] No channel is configured; a real failure would reach nobody.");
    process.exit(1);
  }
  console.log(`[alert-self-test] ${configured.length} configured channel(s) carried the alert.`);
}

main().catch((error) => {
  console.error("[alert-self-test] failed:", error instanceof Error ? error.message : String(error));
  process.exit(1);
});
