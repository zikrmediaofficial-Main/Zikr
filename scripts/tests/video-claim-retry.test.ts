import assert from "node:assert/strict";
import { attemptVideoQueueClaim, isTransientClaimError, runWithVideoClaimAudit } from "../jobs/video-claim-audit";

// The claim is retried only for failures that are worth repeating. A statement timeout on the
// claim is the exact failure that cost Dec 11 two videos, and it must be retried rather than
// taking the run down; a malformed filter must not be retried, because repeating it cannot help.
assert.equal(isTransientClaimError(new Error('Supabase REST 500: {"code":"57014","message":"canceling statement due to statement timeout"}')), true);
assert.equal(isTransientClaimError(new Error("Supabase REST 503: upstream unavailable")), true);
assert.equal(isTransientClaimError(new Error("Supabase REST 502: bad gateway")), true);
assert.equal(isTransientClaimError(Object.assign(new Error("aborted"), { name: "AbortError" })), true);
assert.equal(isTransientClaimError(new Error("Supabase REST 400: invalid input syntax for type uuid")), false);
assert.equal(isTransientClaimError(new Error("Video request 1 no longer owns the processing lease.")), false);
assert.equal(isTransientClaimError("not an error"), false);

async function checkAudit() {
  const timedOut = new Error('Supabase REST 500: {"code":"57014"}');
  let calls = 0;
  let result: unknown;
  await assert.rejects(
    runWithVideoClaimAudit("test-run", (observe) => attemptVideoQueueClaim({
      requestId: "request-a", observe, wait: async () => {},
      patch: async () => { calls += 1; throw timedOut; },
    }), async (audit) => { result = audit; }),
    /Video queue claim failed/,
  );
  assert.equal(calls, 3);
  assert.deepEqual(result, {
    runId: "test-run", runOutcome: "threw", attempts: 3, retries: 2, claimDetailsOmitted: 0,
    claims: [{ requestId: "request-a", attempts: 3, outcome: "request_error" }],
  });

  const lease = [{ id: "request-b", updated_at: "2026-12-15T09:00:00Z", video_url: null }];
  calls = 0;
  const received = await runWithVideoClaimAudit("test-run-2", (observe) => attemptVideoQueueClaim({
    requestId: "request-b", observe, wait: async () => {},
    patch: async () => { if (++calls === 1) throw timedOut; return lease; },
  }), async (audit) => { result = audit; });
  assert.equal(received, lease, "observing a retry must not change the lease response");
  assert.deepEqual(result, {
    runId: "test-run-2", runOutcome: "returned", attempts: 2, retries: 1, claimDetailsOmitted: 0,
    claims: [{ requestId: "request-b", attempts: 2, outcome: "lease_returned" }],
  });
  await runWithVideoClaimAudit("test-run-cap", async (observe) => {
    for (let i = 0; i < 103; i += 1) {
      observe({ requestId: String(i), attempts: 3, outcome: "request_error" });
    }
  }, async (audit) => {
    assert.equal(audit.claims.length, 100, "per-run metadata stops growing after 100 details");
    assert.equal(audit.claimDetailsOmitted, 3, "the readback reports that detail was omitted");
    assert.equal(audit.attempts, 309, "the denominator includes omitted details");
    assert.equal(audit.retries, 206, "retry totals include omitted details");
  });
  await assert.rejects(
    runWithVideoClaimAudit("test-run-3", async () => { throw timedOut; }, async () => { throw new Error("audit storage down"); }),
    (error) => error === timedOut,
    "an audit outage must not mask the original claim error",
  );
}

// The fixture deliberately exercises error annotations. Keep them off the Actions console
// so an expected error is not presented as a failure of this test job.
const original = [console.log, console.warn, console.error] as const;
const captured: string[] = [];
console.log = console.warn = console.error = (...args: unknown[]) => { captured.push(args.join(" ")); };
void checkAudit().then(() => {
  assert.ok(captured.some((line) => line.includes("Video claim audit not persisted for run test-run-3")));
  original[0]("video-claim-retry: retry counts, exhausted claim and persistence failure verified");
}).catch((error) => {
  original[2](error);
  process.exitCode = 1;
}).finally(() => {
  [console.log, console.warn, console.error] = original;
});
