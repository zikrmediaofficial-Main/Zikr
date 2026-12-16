import { randomUUID } from "node:crypto";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";

type ClaimReply = Array<{ id: string; updated_at: string | null; video_url: string | null }> | undefined;
export type ClaimObservation = {
  requestId: string;
  attempts: number;
  outcome: "lease_returned" | "no_lease_returned" | "request_error";
};
export type ObserveClaim = (observation: ClaimObservation) => void;
/**
 * How the run ended.
 *
 * "threw" used to mean two different things: a run that died mid-flight, and a run that finished
 * every claimed row and then failed on purpose because those rows failed. Both were stored as
 * "threw", so a reader of video_automation_runs saw seven claims and the word "threw" and had no
 * way to tell abandoned work from work that was recorded row by row. That ambiguity is why the
 * 2026-12-16 runs looked like they had left seven rows behind.
 */
export type VideoClaimRunOutcome = "returned" | "failed_after_finishing" | "threw";

/** Raised when every row finished and the run still fails on purpose. */
export class RunFailedAfterFinishingError extends Error {
  readonly failures: number;
  constructor(failures: number, message: string) {
    super(message);
    this.name = "RunFailedAfterFinishingError";
    this.failures = failures;
  }
}

export type VideoClaimAudit = {
  runId: string;
  runOutcome: VideoClaimRunOutcome;
  attempts: number;
  retries: number;
  claims: ClaimObservation[];
  claimDetailsOmitted: number;
};
const CLAIM_ATTEMPTS = 3;
const MAX_CLAIM_DETAILS = 100;

export function isTransientClaimError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError" || name === "TimeoutError") return true;
  return /57014|statement timeout|50[0234]|ECONNRESET|fetch failed/i.test(message);
}

export async function attemptVideoQueueClaim({ requestId, patch, observe, wait }: {
  requestId: string;
  patch: () => Promise<ClaimReply>;
  observe: ObserveClaim;
  wait: (attempt: number) => Promise<unknown>;
}): Promise<ClaimReply> {
  let lastError: unknown = null;
  let attempts = 0;
  let outcome: ClaimObservation["outcome"] = "request_error";
  try {
    for (let attempt = 1; attempt <= CLAIM_ATTEMPTS; attempt += 1) {
      attempts += 1;
      try {
        const reply = await patch();
        outcome = reply?.[0] ? "lease_returned" : "no_lease_returned";
        return reply;
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[template-video] Claim attempt ${attempt}/${CLAIM_ATTEMPTS} failed: ${message.slice(0, 240)}`);
        if (!isTransientClaimError(error) || attempt === CLAIM_ATTEMPTS) break;
        await wait(attempt);
      }
    }
    const reason = lastError instanceof Error ? lastError.message : String(lastError);
    console.log(`::error::[template-video] Queue claim failed after ${attempts} attempt(s): ${reason.slice(0, 400)}`);
    throw new Error(`Video queue claim failed: ${reason}`);
  } finally {
    // The observation is only about the PATCH replies, never authoritative queue state.
    // The production observer just appends to this run's array; it does not write in the claim loop.
    observe({ requestId, attempts, outcome });
  }
}

export function videoClaimRunId(env = process.env): string {
  return env.GITHUB_RUN_ID ? `${env.GITHUB_RUN_ID}.${env.GITHUB_RUN_ATTEMPT ?? "1"}` : randomUUID();
}

export async function runWithVideoClaimAudit<T>(runId: string, work: (observe: ObserveClaim) => Promise<T>, persist: (audit: VideoClaimAudit) => Promise<void>): Promise<T> {
  const claims: ClaimObservation[] = [];
  let attempts = 0;
  let retries = 0;
  let claimDetailsOmitted = 0;
  let runOutcome: VideoClaimAudit["runOutcome"] = "threw";
  try {
    const result = await work((observation) => {
      attempts += observation.attempts;
      retries += Math.max(0, observation.attempts - 1);
      if (claims.length < MAX_CLAIM_DETAILS) claims.push(observation);
      else claimDetailsOmitted += 1;
    });
    runOutcome = "returned";
    return result;
  } catch (error) {
    // A run that finished every row and then failed on purpose is not a run that died mid-flight.
    // The row says which, so nobody has to infer it from a log again.
    runOutcome = error instanceof RunFailedAfterFinishingError ? "failed_after_finishing" : "threw";
    throw error;
  } finally {
    try {
      await persist({
        runId,
        runOutcome,
        attempts,
        retries,
        claims,
        claimDetailsOmitted,
      });
    } catch (error) {
      // A telemetry write must not replace the original queue result or exception.
      const message = error instanceof Error ? error.message : String(error);
      console.error(`::error::[background-jobs] Video claim audit not persisted for run ${runId}: ${message}`);
    }
  }
}

export async function persistVideoAutomationAudit(row: Record<string, unknown>, runId: string): Promise<void> {
  // A UUID already in the existing table makes the bounded audit retry idempotent if the
  // first POST committed but its response was lost. No queue row is written by this helper.
  const id = randomUUID();
  await supabaseServerAdminRequest("/rest/v1/video_automation_runs?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal", "Content-Type": "application/json" },
    retryable: true,
    retries: 1,
    timeoutMs: 2500,
    body: JSON.stringify({ ...row, id }),
  });
  console.log(`[background-jobs] Persisted video claim audit for run ${runId} in row ${id}.`);
}
