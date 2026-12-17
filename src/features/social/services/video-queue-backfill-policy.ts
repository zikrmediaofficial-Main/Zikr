/**
 * What may be enqueued for publishing from a video generation request that was never queued.
 *
 * The queue row is normally a by-product of the render: `queueSocialItems` runs immediately after a
 * film is made, so a request that was approved without ever going through that path has no row and
 * nothing that would ever create one. That is the stock this backfill exists for.
 *
 * The refusals are here rather than in the script so they can be tested without a database, and so
 * the reason a request was skipped is one string that a report can print verbatim.
 */
export type BackfillCandidate = {
  id: string;
  status: string | null;
  video_url: string | null;
  content: Record<string, unknown> | null;
};

export function backfillRefusalReason(candidate: BackfillCandidate): string | null {
  if (!candidate.id) return "the request has no id";
  if (candidate.status !== "completed") {
    return `the request is ${candidate.status ?? "without a status"}, and only a completed request has a film to publish`;
  }
  if (!candidate.video_url || !candidate.video_url.trim()) {
    return "the request has no video_url, so there is nothing to publish";
  }
  const approval = candidate.content?.approvalStatus;
  if (approval !== "approved") {
    return `the request's approvalStatus is ${String(approval ?? "missing")}, and the publisher refuses anything that is not approved`;
  }
  return null;
}

export function isBackfillQueueable(candidate: BackfillCandidate): boolean {
  return backfillRefusalReason(candidate) === null;
}
