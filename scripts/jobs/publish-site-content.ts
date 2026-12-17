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

const PUBLISHED_ITEMS_FILE = process.env.PUBLISHED_ITEMS_FILE ?? "/tmp/published-items.json";
const configured = Number(process.env.CONTENT_PUBLISH_BATCH_SIZE ?? "20");
const batchSize = Number.isFinite(configured) ? Math.max(1, Math.min(50, Math.floor(configured))) : 20;

async function main() {
  const result: { claimed: number; published: number; publishedItems?: Array<{ table: string; id: string }>; error?: string } = await processScheduledContent(batchSize);
  console.log("[publish-site-content] " + JSON.stringify({ batchSize, ...result }));
  // The purge step reads this: a count cannot be turned into a path, a row can.
  writeFileSync(PUBLISHED_ITEMS_FILE, JSON.stringify(result.publishedItems ?? [], null, 2) + "\n");
  if (result.error) {
    console.error("[publish-site-content] Queue pass failed: " + result.error);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("[publish-site-content] Fatal: " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
