import { isVideoContentType } from "@/features/videos/services/video-publish-approval";

/**
 * When a queued row can never publish, and how the queue says so.
 *
 * On 2026-12-17 three rows lost their media and stayed `status: queued` with a null video_url. Nothing in
 * the queue could tell them from rows waiting their turn, so the stall guard counted them as due work and
 * reported a publishing stall for nine hours, and the channel watch and the owner read the same three dead
 * rows as a pipeline that had stopped. The rows were the stall.
 *
 * A row that cannot publish is not waiting, and it is not deleted either: the record of what was queued and
 * why it stopped is worth keeping. It gets `status: 'retired'`, which the publisher's candidate query does
 * not ask for and the guard counts separately from waiting rows.
 *
 * The reasons are deliberately narrow. Each one is a fact the row itself carries, so the sweep never guesses
 * at why a row is stuck: a missing file, or media the row has already declared missing. A row that is merely
 * late, blocked by an approval, or waiting on a platform is not retired by this rule - those can still
 * publish, and retiring them would hide real work.
 */
export type QueueRetirementReason = "source_media_missing" | "missing_video_url";

export type RetirableQueueRow = {
  content_type: string | null | undefined;
  video_url: string | null | undefined;
  metadata: Record<string, unknown> | null | undefined;
};

/**
 * Why this row can never publish, or null when it still might.
 *
 * `sourceMediaMissing` comes first because a row that already says its media is gone is the clearest case,
 * whatever its video_url still holds.
 */
export function queueRetirementReason(row: RetirableQueueRow): QueueRetirementReason | null {
  if (row.metadata?.sourceMediaMissing === true) return "source_media_missing";
  const videoUrl = typeof row.video_url === "string" ? row.video_url.trim() : "";
  if (isVideoContentType(String(row.content_type ?? "")) && !videoUrl) return "missing_video_url";
  return null;
}

/**
 * The metadata a retired row keeps: its own fields untouched, plus the record of why it stopped.
 *
 * It carries `sourceMediaMissing: true` as well, because every existing gate already reads that flag to
 * refuse the row - the publisher's platform check, the admin retry, the youtube recovery policy. A retired
 * row that did not set it would still be eligible in code that only knows the older field.
 */
export function retiredRowMetadata(
  metadata: Record<string, unknown> | null | undefined,
  reason: QueueRetirementReason,
  retiredAt: string,
): Record<string, unknown> {
  return {
    ...(metadata ?? {}),
    sourceMediaMissing: true,
    retired: { reason, at: retiredAt },
  };
}

/** The line the guard prints, so a retired row is visible as retired rather than counted as work. */
export function describeRetiredRows(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return `${count} row(s) retired: media missing, so they are not waiting and will not publish`;
}
