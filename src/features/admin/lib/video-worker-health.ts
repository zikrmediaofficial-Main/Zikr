/**
 * What the admin dashboard should say about the video worker.
 *
 * The banner used to say «عامل توليد الفيديو متعطل» - the worker is broken - whenever the last
 * GitHub run concluded failure or cancelled, unless the run's counters happened to satisfy
 * `processed > 0 && failed > 0`. On 2026-12-20 a run that refused its only film recorded
 * `processed_count: 0, failed_count: 1`, so it fell straight through to the outage banner, and six
 * films the gates had correctly refused were announced to the owner as a broken worker. An alarm
 * that cannot tell "a film was refused" from "the worker is down" teaches its reader to ignore it,
 * and then the next real outage looks exactly like the last refusal.
 *
 * The distinction is real, and it lives on the film row: a refusal carries its gate's own sentence
 * in `error_details`, while an outage leaves no film at all (the run died before claiming one, or
 * no run finished). So this reads the refused film rather than the run's counters.
 *
 * THE BRIDGE, and it is deliberately temporary: this reads a film's error text because the run
 * record has no refusal count yet. `video_automation_runs` carries processed/completed/failed and
 * a claim audit, but nothing that says "this failure was a gate refusing the film". When the worker
 * records that per item (the second half of this defect: a batch of refusals must not exit 1), the
 * `refusedFilm` input here becomes a count and this module stops reading a sentence. A check that
 * measures a sentence is one rewording away from measuring nothing - the tests in
 * scripts/tests/video-worker-health.test.ts are what hold it until then.
 */

/** The scheduled worker runs every 6 hours; a gap longer than this means it is broken or not starting. */
export const WORKER_STALE_AFTER_HOURS = 14;

export type WorkerRunNote = {
  status?: string;
  runId?: string;
  runUrl?: string;
  at?: string;
  event?: string;
};

export type WorkerRunCounts = {
  startedAt: string | null;
  finishedAt: string | null;
  processed: number;
  failed: number;
  completed: number;
};

/** The film the run refused, if it refused one: the row's own id and the gate's own sentence. */
export type RefusedFilm = { id: string; reason: string; status: string | null } | null;

export type VideoWorkerHealth =
  | { kind: "healthy" }
  | {
      kind: "refusals";
      refused: number;
      processed: number;
      /** False when the counts came from a different run than the one linked below. */
      countsFromLinkedRun: boolean;
      filmId: string | null;
      reason: string | null;
      runUrl: string | null;
    }
  | {
      kind: "outage";
      failed: boolean;
      stale: boolean;
      hoursSince: number | null;
      status: string | null;
      runUrl: string | null;
    };

function safeNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * The one decision the banner renders.
 *
 * - healthy: the last run did not fail and the queue has been touched inside the window.
 * - refusals: the run failed, but it refused a film and said why. The worker ran; a gate said no.
 * - outage: the run failed with no film behind it, or nothing has finished in 14 hours.
 *
 * A stale queue is an outage even when a refusal is recorded: no run for fourteen hours is the
 * worker not starting, whatever the last film said.
 */
export function resolveVideoWorkerHealth(input: {
  note: WorkerRunNote | null;
  counts: WorkerRunCounts | null;
  refusedFilm: RefusedFilm;
  /**
   * Whether `counts` belongs to the same run as `note`. The note comes from the workflow's own
   * record and the counts from the newest queue row, so they can describe two different runs; when
   * they do, the refusal count is the queue's, not the linked run's, and the banner must not say
   * "the last run refused N" about a run it did not count. Callers pass false when they cannot
   * prove the two ids match.
   */
  sameRun: boolean;
  now: number;
}): VideoWorkerHealth {
  const { note, counts, refusedFilm, sameRun, now } = input;
  const failed = note?.status === "failure" || note?.status === "cancelled";
  const finishedAt = counts?.finishedAt ?? null;
  const finishedMs = finishedAt ? Date.parse(finishedAt) : Number.NaN;
  const hoursSince = Number.isFinite(finishedMs) ? (now - finishedMs) / 3_600_000 : null;
  const stale = hoursSince !== null && hoursSince > WORKER_STALE_AFTER_HOURS;
  if (!failed && !stale) return { kind: "healthy" };

  const runUrl = note?.runUrl && /^https:\/\/github\.com\//.test(note.runUrl) ? note.runUrl : null;
  if (failed && !stale && refusedFilm) {
    return {
      kind: "refusals",
      refused: safeNumber(counts?.failed) || 1,
      processed: safeNumber(counts?.processed),
      countsFromLinkedRun: sameRun,
      filmId: refusedFilm.id,
      reason: refusedFilm.reason.trim() || null,
      runUrl,
    };
  }
  return {
    kind: "outage",
    failed,
    stale,
    hoursSince,
    status: note?.status ?? null,
    runUrl,
  };
}
