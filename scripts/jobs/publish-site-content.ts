/**
 * Dedicated site content publisher.
 *
 * Article and site publication used to run only inside the AI video worker
 * (BACKGROUND_JOB_TARGET=videos), so it inherited that worker's fate: while the
 * video worker was disabled, failing its own QA, or simply between its four
 * daily runs, due articles sat unpublished and every written social post waiting
 * on them stalled behind them. 2026-12-03: an article queued at 05:59Z waited for
 * the 09:17Z video run because the earlier run had already finished when the
 * article was created.
 *
 * This entry point runs the same processScheduledContent job with every existing
 * check intact: the atomic queue claim, the purge lock, kids safety, the
 * canonical media resolver and the compare-and-set publication write. It does not
 * generate anything and takes no video or social credentials.
 */
import { writeFileSync } from "node:fs";
import { processScheduledContent } from "./content-publishing";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { queueStoreMode, registerQueueBackend } from "../../src/lib/queue-d1/client";

const PUBLISHED_ITEMS_FILE = process.env.PUBLISHED_ITEMS_FILE ?? "/tmp/published-items.json";
const configured = Number(process.env.CONTENT_PUBLISH_BATCH_SIZE ?? "20");
const batchSize = Number.isFinite(configured) ? Math.max(1, Math.min(50, Math.floor(configured))) : 20;

async function main() {
  // This entry point runs on its own, so it never passes through run-background-jobs.ts and would
  // otherwise answer every queue call over REST - which is 402 for as long as the project is over
  // its egress quota. The runner registers the driver the same way; the import stays dynamic and
  // Node-only so `pg` never enters the Worker bundle that OpenNext compiles from this source tree.
  if (queueStoreMode() === "postgres") {
    const { pgRequest, pgExactCount } = await import("../../src/lib/queue-pg/client");
    registerQueueBackend({ request: pgRequest, exactCount: pgExactCount });
    console.log("[publish-site-content] Queue backend: postgres (direct connection, registered by the publisher).");
  }
  const result: { claimed: number; published: number; publishedItems?: Array<{ table: string; id: string }>; error?: string } = await processScheduledContent(batchSize);
  console.log("[publish-site-content] " + JSON.stringify({ batchSize, ...result }));
  // The purge step reads this: a count cannot be turned into a path, a row can.
  writeFileSync(PUBLISHED_ITEMS_FILE, JSON.stringify(result.publishedItems ?? [], null, 2) + "\n");
  if (result.error) {
    console.error("[publish-site-content] Queue pass failed: " + result.error);
    process.exitCode = 1;
  }
  if (result.claimed === 0 && result.published === 0 && !result.error) {
    // A quiet tick has to say what it looked for and found none of. "claimed 0, published 0" alone
    // reads as success on the run page, and three slots in a row reported green on 17-18 December
    // while the channel got nothing - the tick was not blind, the queue was empty, and nobody could
    // tell the two apart. So the verdict names the next queued row and when it falls due, and a row
    // that was already due and still queued after the pass is a failure rather than a quiet tick.
    const next = await supabaseServerAdminRequest<Array<{ id: string; scheduled_at: string | null }>>(
      "/rest/v1/content_publish_queue?status=eq.queued&select=id,scheduled_at&order=scheduled_at.asc&limit=1",
    );
    const nextRow = next?.[0];
    const nowMs = Date.now();
    if (!nextRow) {
      console.log("::warning::[publish-site-content] Quiet tick: nothing was claimed and nothing published because content_publish_queue holds no queued row at all.");
    } else if (nextRow.scheduled_at && Date.parse(nextRow.scheduled_at) > nowMs) {
      const minutes = Math.round((Date.parse(nextRow.scheduled_at) - nowMs) / 60000);
      console.log(
        "::warning::[publish-site-content] Quiet tick: nothing was claimed and nothing published because nothing is due; the next queued row (" +
          nextRow.id +
          ") falls due at " +
          nextRow.scheduled_at +
          ", " +
          minutes +
          " minute(s) from now.",
      );
    } else {
      console.error(
        "::error::[publish-site-content] The pass claimed nothing and published nothing, yet row " +
          nextRow.id +
          " was due at " +
          String(nextRow.scheduled_at) +
          " and is still queued: the publisher did not take work it was meant to take.",
      );
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.error("[publish-site-content] Fatal: " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
