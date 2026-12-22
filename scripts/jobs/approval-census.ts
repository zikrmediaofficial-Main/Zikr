#!/usr/bin/env node
/**
 * The queue's approval state under the attested rule, as a census.
 *
 * Read-only, and it writes nothing anywhere. It answers the question that has to be answered before
 * anyone is told "the gates decide": for every queued video row that is due now or within the next
 * slot, which of the five approval checks is attested, which is not, and how many rows would publish
 * under the rule. A count that comes back zero is the finding, not a failure of the census.
 *
 * The same two modules the publisher uses decide it here - `decideFromRender` for the predicate and
 * `attestVideoApprovalChecks` for the five checks - so the census cannot describe a rule the publisher
 * does not apply.
 *
 * Run: pnpm tsx scripts/jobs/approval-census.ts [--window-hours 6] [--json]
 */
import { installQueueBackend } from "../lib/install-queue-backend";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { decideFromRender, factsFromRenderContent } from "@/features/videos/services/video-auto-approval-wiring";
import { attestVideoApprovalChecks, attestationsComplete } from "@/features/videos/services/automated-approval-attestation";
import type { VideoMediaFacts } from "@/features/videos/services/video-frame-diversity";
import { REQUIRED_VIDEO_APPROVAL_CHECKS } from "@/features/videos/services/video-publish-approval";

type QueueRow = {
  id: string;
  content_id: string | null;
  content_type: string;
  title: string | null;
  body: string | null;
  video_url: string | null;
  scheduled_at: string | null;
  metadata: Record<string, unknown> | null;
};

type RequestRow = {
  id: string;
  status: string;
  category: string | null;
  video_url: string | null;
  source_hash: string | null;
  content_hash: string | null;
  template_version: string | null;
  content: Record<string, unknown> | null;
};

function arg(name: string, fallback: number): number {
  const index = process.argv.indexOf("--" + name);
  if (index === -1) return fallback;
  const value = Number(process.argv[index + 1]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** The file's own facts, when the render recorded them; null means it did not, which refuses audio. */
function mediaFactsFrom(content: Record<string, unknown> | null): VideoMediaFacts | null {
  const qa = record(content?.videoTechnicalQa);
  const media = record(qa?.media);
  if (!media) return null;
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const facts: VideoMediaFacts = {
    videoCodec: typeof media.videoCodec === "string" ? media.videoCodec : "",
    audioCodec: typeof media.audioCodec === "string" ? media.audioCodec : "",
    width: number(media.width) ?? 0,
    height: number(media.height) ?? 0,
    frameRate: number(media.frameRate) ?? 0,
    durationSeconds: number(media.durationSeconds) ?? 0,
    sizeBytes: number(media.sizeBytes) ?? 0,
    audioMeanVolumeDb: number(media.audioMeanVolumeDb) ?? Number.NaN,
    audioPeakVolumeDb: number(media.audioPeakVolumeDb) ?? Number.NaN,
    containerFormat: typeof media.containerFormat === "string" ? media.containerFormat : "",
  };
  return facts;
}

/** The caption probe's own verdict, when one was recorded for this render. */
function captionsFrom(content: Record<string, unknown> | null): { rendered: boolean | null; verifiedAt: string | null } | null {
  const probe = record(content?.captionRenderProbe);
  if (!probe) return null;
  return {
    rendered: probe.status === "passed" ? true : probe.status === "failed" ? false : null,
    verifiedAt: typeof probe.probedAt === "string" ? probe.probedAt : null,
  };
}

async function main() {
  await installQueueBackend("[approval-census]");
  const windowHours = arg("window-hours", 6);
  const json = process.argv.includes("--json");
  const now = Date.now();
  const until = new Date(now + windowHours * 3_600_000).toISOString();

  const rows = await supabaseServerAdminRequest<QueueRow[]>(
    "/rest/v1/social_publish_queue?status=eq.queued"
    + "&content_type=in.(video,clip)"
    + "&or=(scheduled_at.is.null,scheduled_at.lte." + encodeURIComponent(until) + ")"
    + "&select=id,content_id,content_type,title,body,video_url,scheduled_at,metadata&order=scheduled_at.asc&limit=200",
  );
  const contentIds = [...new Set((rows ?? []).map((row) => row.content_id).filter((id): id is string => Boolean(id)))];
  const requests = contentIds.length
    ? await supabaseServerAdminRequest<RequestRow[]>(
      "/rest/v1/video_generation_requests?id=in.(" + contentIds.map(encodeURIComponent).join(",") + ")"
      + "&select=id,status,category,video_url,source_hash,content_hash,template_version,content&limit=200",
    )
    : [];
  const byId = new Map((requests ?? []).map((row) => [row.id, row]));

  const census = (rows ?? []).map((row) => {
    const request = row.content_id ? byId.get(row.content_id) ?? null : null;
    const content = record(request?.content);
    const decision = decideFromRender(factsFromRenderContent({
      title: row.title ?? "",
      description: row.body ?? "",
      content: content ?? {},
      renderDurationMs: 0,
      templateVersion: request?.template_version ?? null,
      category: request?.category ?? null,
    }));
    const attestation = attestVideoApprovalChecks({ decision, media: mediaFactsFrom(content), captions: captionsFrom(content) });
    return {
      id: row.id,
      scheduledAt: row.scheduled_at,
      contentId: row.content_id,
      predicateApproved: decision.approved,
      checks: attestation.checks,
      missing: attestation.missing,
      wouldPublish: attestationsComplete(attestation.checks),
    };
  });

  const perCheck = Object.fromEntries(REQUIRED_VIDEO_APPROVAL_CHECKS.map((check) => [
    check,
    census.filter((entry) => entry.checks[check] === true).length,
  ]));
  const summary = {
    checkedAt: new Date().toISOString(),
    windowHours,
    rows: census.length,
    wouldPublish: census.filter((entry) => entry.wouldPublish).length,
    wouldWait: census.filter((entry) => !entry.wouldPublish).length,
    attestedPerCheck: perCheck,
    blockedBy: Object.fromEntries(REQUIRED_VIDEO_APPROVAL_CHECKS.map((check) => [
      check,
      census.filter((entry) => entry.checks[check] !== true).length,
    ])),
  };

  if (json) {
    console.log(JSON.stringify({ summary, rows: census }, null, 2));
    return;
  }
  console.log("[approval-census] " + JSON.stringify(summary));
  for (const entry of census) {
    console.log(
      "[approval-census] " + entry.id + " scheduled " + (entry.scheduledAt ?? "(none)")
      + " would " + (entry.wouldPublish ? "publish" : "wait")
      + (entry.missing.length ? " - " + entry.missing.join("; ") : ""),
    );
  }
}

main().catch((error) => {
  console.error("[approval-census] " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
