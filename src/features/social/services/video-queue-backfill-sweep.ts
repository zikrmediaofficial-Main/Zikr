import { queueRefusalForRequestContent } from "../../videos/services/qa-only-queue-refusal";

/**
 * Find finished films that nothing queued, and queue them.
 *
 * On 2026-12-23 a publisher run woke at 09:22:23Z, claimed nothing and returned. A film rendered
 * immediately before it therefore had no social_publish_queue row and nothing that would ever look
 * for one: the queue row is written by the run that claims the film, so a run that claims nothing
 * leaves the film finished and unreachable. It took a person with SQL access reading a report to
 * notice, and that is not a property a publishing pipeline can rest on.
 *
 * The enqueue half already exists - scripts/jobs/enqueue-approved-video.ts writes the row the worker
 * would have written, through the worker's own function and its own refusals. What did not exist is
 * discovery: every path into that tool needs somebody to already know the request id.
 *
 * So this is the discovery, and nothing else. It reads candidates, asks whether a queue row already
 * points at the film, and hands the ones that do not to the same enqueue path. Two rules make it safe
 * to run on every tick:
 *
 *   - A film that already has a row is REPORTED, never written. That is the second-pass property: the
 *     second run of a sweep must find its own work and do nothing, or the sweep becomes a duplicate
 *     factory the first time it runs twice.
 *   - A refusal from the publisher's own policy is reported with its reason, not skipped. A silent
 *     skip is how a film goes missing twice: once from the queue and once from the report.
 *
 * It is deliberately a function over injected dependencies rather than a script that talks to the
 * database itself, so the test can build the situation from an artefact - one finished film, an empty
 * queue - and assert what the sweep did to it, rather than asserting that the sweep ran.
 */

/**
 * The marker a swept row carries, so a person can find the rows a sweep wrote.
 *
 * It goes in `metadata`, not in `automation_key`. `automation_key` is what the factory's own
 * findSocialQueueByAutomationKey dedupes on, so renaming it on a swept row would make the factory's
 * next run see no row and insert a second one - the exact failure this sweep exists to prevent.
 * `metadata` is a named-key object the queue already uses (platformResults, authBlocked, attempts,
 * reciter, render...), every reader picks its own keys out of it, and none of them compares the whole
 * object, so an extra key is additive. Merged rather than replaced: a PATCH on a jsonb column writes
 * the column, so dropping the existing keys would blind the publisher.
 */
export function mergeSweepMarker(
  existing: Record<string, unknown> | null | undefined,
  requestId: string,
  at: string,
): Record<string, unknown> {
  return { ...(existing ?? {}), sweep: `queue-sweep:${requestId}`, sweptAt: at };
}

export type SweepCandidate = {
  id: string;
  category: string | null;
  /** The request's own content, so a QA-only render can be refused before anything is written. */
  content?: unknown;
};

export type SweepDeps = {
  /** Completed requests with a video file, newest first. The caller decides how many to read. */
  findCandidates: (limit: number) => Promise<SweepCandidate[]>;
  /** Every queue row that already points at this film, by content_id. */
  existingRows: (contentId: string) => Promise<Array<{ id: string; status: string | null }>>;
  /** The worker's own enqueue path. Returns the outcome it reported. */
  enqueue: (candidate: SweepCandidate) => Promise<{ status: string; reason?: string }>;
  apply: boolean;
};

export type SweepResult = {
  considered: number;
  queued: number;
  wouldQueue: string[];
  /** Films that already had a row: the second-pass report. */
  found: Array<{ id: string; rowIds: string[] }>;
  refused: Array<{ id: string; reason: string }>;
};

export async function sweepMissingQueueRows(
  deps: SweepDeps,
  limit: number,
): Promise<SweepResult> {
  const result: SweepResult = { considered: 0, queued: 0, wouldQueue: [], found: [], refused: [] };
  const candidates = await deps.findCandidates(limit);
  for (const candidate of candidates) {
    result.considered += 1;
    // A QA render is not a film that lost its row; it is a film that was never meant to have one. The
    // worker's enqueue refuses it too, but a sweep that offers it every tick is a sweep that keeps
    // handing the same refusal to the same row.
    const qaRefusal = queueRefusalForRequestContent(candidate.content);
    if (qaRefusal) {
      result.refused.push({ id: candidate.id, reason: qaRefusal });
      continue;
    }
    const rows = await deps.existingRows(candidate.id);
    if (rows.length > 0) {
      // Reported, not written. This is the assertion that keeps a second pass harmless.
      result.found.push({ id: candidate.id, rowIds: rows.map((row) => row.id) });
      continue;
    }
    if (!deps.apply) {
      result.wouldQueue.push(candidate.id);
      continue;
    }
    const outcome = await deps.enqueue(candidate);
    if (outcome.status === "queued") {
      result.queued += 1;
      continue;
    }
    // not_required is the worker's own gate declining, and it carries a reason. Counting it as
    // neither would report a clean sweep that wrote nothing.
    result.refused.push({ id: candidate.id, reason: outcome.reason ?? outcome.status });
  }
  return result;
}
