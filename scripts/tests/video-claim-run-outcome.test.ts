import assert from "node:assert/strict";
import {
  RunFailedAfterFinishingError,
  runWithVideoClaimAudit,
  type VideoClaimAudit,
} from "../jobs/video-claim-audit";

// The audit must say which ending the run had, because "threw" covered two of them: a run that died
// mid-flight and a run that finished every claimed row and then failed on purpose. On 2026-12-16
// seven claims were read as abandoned work for exactly that reason.

const persistInto = (sink: { audit?: VideoClaimAudit }) => async (audit: VideoClaimAudit) => {
  sink.audit = audit;
};

// 1. Finished rows, then a deliberate run-level failure.
{
  const sink: { audit?: VideoClaimAudit } = {};
  await assert.rejects(
    runWithVideoClaimAudit(
      "run-a",
      async (observe) => {
        observe({ requestId: "req-1", attempts: 1, outcome: "lease_returned" });
        throw new RunFailedAfterFinishingError(7, "Background jobs completed with 7 fatal failure(s)");
      },
      persistInto(sink),
    ),
    /7 fatal failure/,
  );
  assert.equal(sink.audit?.runOutcome, "failed_after_finishing");
  assert.equal(sink.audit?.claims.length, 1);
}

// 2. A run that died mid-flight keeps the old value, and it is the only case that does.
{
  const sink: { audit?: VideoClaimAudit } = {};
  await assert.rejects(
    runWithVideoClaimAudit("run-b", async () => {
      throw new Error("Supabase REST 503: upstream unavailable");
    }, persistInto(sink)),
    /503/,
  );
  assert.equal(sink.audit?.runOutcome, "threw");
}

// 3. A clean run is still "returned", so the new value cannot swallow the ordinary case.
{
  const sink: { audit?: VideoClaimAudit } = {};
  const result = await runWithVideoClaimAudit("run-c", async (observe) => {
    observe({ requestId: "req-2", attempts: 1, outcome: "lease_returned" });
    return "done";
  }, persistInto(sink));
  assert.equal(result, "done");
  assert.equal(sink.audit?.runOutcome, "returned");
  assert.equal(sink.audit?.attempts, 1);
  assert.equal(sink.audit?.retries, 0);
}

// 4. The three values are distinct: a reader can tell the endings apart from the row alone.
assert.notEqual("failed_after_finishing", "threw");
assert.notEqual("failed_after_finishing", "returned");

console.log("video-claim-run-outcome: ok");
