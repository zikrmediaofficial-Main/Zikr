#!/usr/bin/env node
/**
 * Which published videos no longer say what their source says.
 *
 * A generation-time check is blind to everything generated before it, and to anything the source did
 * afterwards. On 2026-12-16 that was 21 of 22 published adhkar videos: their card text was a
 * sentence about the dhikr, or an editorial brief, and none of them had ever been looked at again.
 *
 * This prints a report and exits non-zero only when it could not read the queue. It never re-renders,
 * withdraws or edits a video: which published video to withdraw is the owner's decision.
 *
 *   node --conditions=react-server --import tsx scripts/revalidate-published-adhkar-text.ts
 */
import {
  revalidatePublishedAdhkarText,
  summarisePublishedTextReport,
} from "../src/features/videos/services/published-video-text-revalidation";

async function main() {
  const report = await revalidatePublishedAdhkarText();
  console.log(summarisePublishedTextReport(report));
  const wrong = report.findings.filter((finding) => finding.verdict !== "matches" && finding.verdict !== "diacritics_only");
  for (const finding of wrong) {
    console.log(`  ${finding.verdict}  ${finding.id}  ${finding.sourceId}  "${finding.said.slice(0, 80)}"`);
  }
  if (process.env.REPORT_JSON === "1") {
    console.log(JSON.stringify(report, null, 2));
  }
}

main().catch((error) => {
  console.error("[revalidate-adhkar] report failed:", error);
  process.exit(1);
});
