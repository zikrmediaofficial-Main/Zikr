import { buildProcessingVideoRequestLeaseFilter } from "./video-queue-claim";

/**
 * Releasing a claimed row after a throw.
 *
 * A claim sets status=processing and hands the row to one worker. Every path that finishes the row
 * writes it back itself, and the per-row catch covers a failed attempt. What was missing is the
 * third ending: a throw that escapes the row loop after the claim. Those rows stayed processing
 * until the next run's stale pass reclaimed them, thirty minutes later, and the run audit said only
 * "threw" - which read as abandoned work.
 *
 * The release below is the same compare-and-set the lease itself uses, so it can only ever write the
 * row this worker still holds. It counts as an attempt, because a released row that did not climb
 * would be a free retry and a claim loop.
 */

export type ReleaseClaimedRowPatch = (
  filter: string,
  body: Record<string, unknown>,
) => Promise<Array<{ id: string }> | undefined>;

export type ReleaseClaimedRowInput = {
  requestId: string;
  /** The row version the worker's lease last observed, or null when the claim returned none. */
  leaseUpdatedAt: string | null | undefined;
  /** The master the lease pins, resolved exactly as the claim path resolves it. */
  leaseVideoUrl: string | null;
  /** Attempts after this release, i.e. the previous generation_attempts plus one. */
  attempts: number;
  /** True when the attempt limit is reached and the row must stop rather than wait. */
  terminal: boolean;
  nextRetryAt: string | null;
  message: string;
  patch: ReleaseClaimedRowPatch;
  now?: Date;
};

export type ReleaseClaimedRowResult =
  | { released: true; status: "retry_wait" | "failed"; filter: string; blind: boolean }
  | { released: false; why: "lease_lost" };

/**
 * The lease filter when a row version is known, and a status-only filter when the claim came back
 * without one. The status-only case is narrow on purpose: it is used seconds after this worker's own
 * claim, for a row the claim has already set to processing, and it is reported as blind so a reader
 * can tell the two apart in the log.
 */
export function buildReleaseFilter(input: {
  requestId: string;
  leaseUpdatedAt: string | null | undefined;
  leaseVideoUrl: string | null;
}): { filter: string; blind: boolean } {
  const fenced = buildProcessingVideoRequestLeaseFilter(
    input.requestId,
    input.leaseUpdatedAt,
    input.leaseVideoUrl,
  );
  if (fenced) return { filter: fenced, blind: false };
  return {
    filter: `id=eq.${encodeURIComponent(input.requestId.trim())}&status=eq.processing`,
    blind: true,
  };
}

export async function releaseClaimedRowAfterThrow(
  input: ReleaseClaimedRowInput,
): Promise<ReleaseClaimedRowResult> {
  const { filter, blind } = buildReleaseFilter(input);
  const status = input.terminal ? "failed" : "retry_wait";
  const rows = await input.patch(filter, {
    status,
    generation_attempts: input.attempts,
    next_retry_at: input.terminal ? null : input.nextRetryAt,
    error_message: "Template generation aborted after the claim",
    error_details: input.message.slice(0, 2000),
    updated_at: (input.now ?? new Date()).toISOString(),
  });
  if (!rows?.[0]?.id) return { released: false, why: "lease_lost" };
  return { released: true, status, filter, blind };
}
