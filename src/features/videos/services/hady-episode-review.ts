import type { HadyEpisodeReviewRecord } from "../data/hady-episodes";
import { hadyScriptSha256, type EpisodeSegment } from "../shows/episode-contract";

/**
 * Whether one week may be rendered, decided from that week's own approval.
 *
 * There is no fallback to a season-wide approval and no default. An episode with no record of its own
 * is not approved; a record whose script digest or source no longer matches the episode approves
 * nothing. Each refusal names which of those it is, so the run logs a reason rather than a silence.
 */
export type HadyEpisodeReviewVerdict =
  | { approved: true; review: { status: "approved"; reviewer: string; reviewedAt: string; shown: { scriptSha256: string; artifact: string; sourceId: string } } }
  | { approved: false; reason: string };

export function resolveHadyEpisodeReview(
  records: readonly HadyEpisodeReviewRecord[],
  week: number,
  segments: readonly EpisodeSegment[],
  sourceId: string,
): HadyEpisodeReviewVerdict {
  const record = records.find((entry) => entry.week === week);
  if (!record) return { approved: false, reason: "no review record names week " + week };
  if (!record.reviewer?.trim() || record.reviewer.trim().startsWith("system:")) {
    return { approved: false, reason: "the record for week " + week + " names no human reviewer" };
  }
  if (!record.reviewedAt || !Number.isFinite(Date.parse(record.reviewedAt))) {
    return { approved: false, reason: "the record for week " + week + " has no valid review time" };
  }
  const shown = record.shown;
  if (!shown || typeof shown.scriptSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(shown.scriptSha256)) {
    return { approved: false, reason: "the record for week " + week + " has no script digest" };
  }
  if (shown.scriptSha256.toLowerCase() !== hadyScriptSha256(segments)) {
    return { approved: false, reason: "the script for week " + week + " has changed since it was approved" };
  }
  if (shown.sourceId !== sourceId) {
    return {
      approved: false,
      reason: "the record for week " + week + " approves a different source (" + shown.sourceId + ")",
    };
  }
  return {
    approved: true,
    review: {
      status: "approved",
      reviewer: record.reviewer.trim(),
      reviewedAt: record.reviewedAt,
      shown: { ...shown },
    },
  };
}
