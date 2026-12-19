/**
 * Read-only preflight for video catalog versus confirmed queue history.
 * This check does not repair or discover publication IDs. The following audit
 * writer can repair only catalog state authorized by confirmed queue events.
 */
import { getServerEnv } from "../../src/lib/env";
import { isVideoContentType } from "../../src/features/videos/services/video-publish-approval";
import {
  isUnlinkedInternalVideoMedia,
  resolveLatestConfirmedYoutubeQueueState,
  type YoutubeQueuePublicationState,
} from "../../src/features/videos/services/video-media-contract";
import { inspectVideoMediaDivergence, type VideoMediaDivergence, type VideoMediaDivergenceRow } from "../../src/features/videos/services/video-media-divergence";
import { supabaseServerAdminExactCount, supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { assertCompleteVideoMediaAuditInventory } from "../../src/features/videos/services/video-media-audit-outcome";
import { appendGithubStepSummary, reportGithubOutput, safePublicSummaryText } from "./video-media-audit-summary";

type JsonRecord = Record<string, unknown>;
type VideoCatalogRow = VideoMediaDivergenceRow & {
  slug: string;
  title: string;
  published: boolean;
};
type SocialQueueRow = {
  content_id: string | null;
  content_type: string;
  status: string;
  metadata: JsonRecord | null;
  published_at: string | null;
};

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function divergenceSummary(results: VideoMediaDivergence[], checked: number, at: string): string {
  const findings = results.filter((result) => result.state !== "in_sync" && result.state !== "no_confirmed_reference");
  const lines = [
    "## Read-only video media divergence check",
    `Checked ${checked} published factory video row(s) at ${safePublicSummaryText(at, 80)}.`,
    findings.length === 0
      ? "Preflight status: PASS. No catalog/confirmed-queue divergence found."
      : `Preflight status: FINDINGS (${findings.length}); the workflow gate will classify whether the writer may run.`,
  ];
  if (findings.length === 0) return lines.join("\n");
  lines.push("", "| Classification | Video row | Request | Catalog YouTube ID | Queue YouTube ID | Reason |", "|---|---|---|---|---|---|");
  for (const result of findings) {
    const catalogId = "catalogYoutubeId" in result ? result.catalogYoutubeId : "n/a";
    const queueId = "queueYoutubeId" in result ? result.queueYoutubeId : "n/a";
    const reason = "reason" in result ? result.reason : "unknown";
    lines.push(`| ${safePublicSummaryText(result.state, 80)} | ${safePublicSummaryText(result.id, 80)} | ${safePublicSummaryText(result.requestId || "missing", 100)} | ${safePublicSummaryText(catalogId, 100)} | ${safePublicSummaryText(queueId, 100)} | ${safePublicSummaryText(reason, 240)} |`);
  }
  return lines.join("\n");
}

async function main() {
  const env = getServerEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Read-only video media divergence check requires the production Supabase service-role environment.");
  }
  const [videos, queue, videoTableCount, socialQueueTableCount] = await Promise.all([
    supabaseServerAdminRequest<VideoCatalogRow[]>(
      "/rest/v1/videos?published=eq.true&metadata->>generator=eq.zikr_internal_video_factory&select=id,slug,title,published,youtube_id,metadata&order=created_at.asc&limit=1000",
    ),
    supabaseServerAdminRequest<SocialQueueRow[]>(
      "/rest/v1/social_publish_queue?status=in.(published,partial)&select=content_id,content_type,status,metadata,published_at&order=published_at.desc&limit=1000",
    ),
    supabaseServerAdminExactCount("videos"),
    supabaseServerAdminExactCount("social_publish_queue"),
  ]);
  assertCompleteVideoMediaAuditInventory(videoTableCount, socialQueueTableCount);

  const queueRowsByRequest = new Map<string, SocialQueueRow[]>();
  for (const row of queue ?? []) {
    if (!row.content_id || !isVideoContentType(row.content_type)) continue;
    const rows = queueRowsByRequest.get(row.content_id) ?? [];
    rows.push(row);
    queueRowsByRequest.set(row.content_id, rows);
  }
  const queueStateByRequest = new Map<string, YoutubeQueuePublicationState>();
  for (const [requestId, rows] of queueRowsByRequest) {
    const state = resolveLatestConfirmedYoutubeQueueState(rows);
    if (state) queueStateByRequest.set(requestId, state);
  }

  const rows = videos ?? [];
  const results: VideoMediaDivergence[] = [];
  for (const row of rows) {
    if (isUnlinkedInternalVideoMedia(row as Record<string, unknown>)) continue;
    const metadata = asRecord(row.metadata);
    const requestId = typeof metadata.videoGenerationRequestId === "string"
      ? metadata.videoGenerationRequestId.trim()
      : "";
    results.push(inspectVideoMediaDivergence({
      id: row.id,
      videoGenerationRequestId: requestId,
      youtube_id: row.youtube_id,
      metadata: row.metadata,
    }, requestId ? queueStateByRequest.get(requestId) ?? null : null));
  }

  const findings = results.filter((result) => result.state !== "in_sync" && result.state !== "no_confirmed_reference");
  const repairableOnly = findings.length > 0 && findings.every((result) => result.state === "catalog_stale");
  reportGithubOutput("has_findings", String(findings.length > 0));
  reportGithubOutput("repairable", String(repairableOnly));
  const at = new Date().toISOString();
  await appendGithubStepSummary(divergenceSummary(results, rows.length, at));
  console.log("[video-media-divergence] " + JSON.stringify({ checked: rows.length, findings: findings.length, repairableOnly, at }));
  for (const result of findings) {
    console.error("[video-media-divergence] finding:", JSON.stringify(result));
  }
  if (findings.length > 0) {
    console.error(`[video-media-divergence] ${findings.length} divergence(s); see this step's summary for classifications.`);
  }
}

main().catch(async (error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error("[video-media-divergence] failed:", message);
  try {
    reportGithubOutput("has_findings", "false");
    reportGithubOutput("repairable", "false");
  } catch (outputError) {
    console.error("[video-media-divergence] could not write repairable output:", outputError instanceof Error ? outputError.message : String(outputError));
  }
  try {
    await appendGithubStepSummary([
      "## Read-only video media divergence check",
      "The check could not complete.",
      "",
      `Reason: ${safePublicSummaryText(message, 1000)}`,
    ].join("\n"));
  } catch (summaryError) {
    console.error("[video-media-divergence] could not write step summary:", summaryError instanceof Error ? summaryError.message : String(summaryError));
  }
  process.exitCode = 1;
});
