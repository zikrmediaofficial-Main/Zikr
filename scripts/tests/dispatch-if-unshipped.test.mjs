/**
 * The five guards on an alarm that is allowed to deploy, each asserted on its own.
 *
 * A guard that is described in a comment but not asserted is the shape this codebase spent
 * 2026-12-18 removing: a field asserting something nobody checks.
 */
import assert from "node:assert/strict";
import { decideDispatch, MAX_DISPATCHES_PER_DAY, ELEVATED_ERROR_RATE_PCT } from "../lib/dispatch-decision.mjs";

const base = {
  served: "a780aae8ba6d07361b352c55bfad72f01a14b498",
  main: "067ee7e400000000000000000000000000000000",
  deployInFlight: false,
  lastAttemptOnTarget: "none",
  shippedDispatchesLast24h: 0,
  errorRatePct: 0.5,
};

assert.equal(decideDispatch(base).dispatch, true, "a real gap in a quiet hour with no deploy in flight is dispatched");

// A run that shipped and then failed a verification step is not a broken deploy. On 2026-12-18 the
// deploy steps on f104631b all succeeded and the 390px smoke failed afterwards; the run read
// `failure`, and before this the commit was frozen out of the automatic path by a drawer.
assert.equal(
  decideDispatch({ ...base, lastAttemptOnTarget: "failure", deployOutcome: "shipped" }).dispatch,
  true,
  "a run whose deploy steps succeeded is shipped, whatever its conclusion says",
);
assert.equal(
  decideDispatch({ ...base, lastAttemptOnTarget: "failure", deployOutcome: "not-shipped" }).dispatch,
  false,
  "a run whose deploy steps failed is a broken deploy and is never retried automatically",
);
assert.equal(
  decideDispatch({ ...base, lastAttemptOnTarget: "failure" }).dispatch,
  false,
  "an unknown deploy outcome is refused: unreadable is not shipped",
);
assert.equal(
  decideDispatch({ ...base, lastAttemptOnTarget: "failure", deployOutcome: "unknown" }).dispatch,
  false,
  "an unreadable deploy outcome is refused too",
);

// 1. An unreadable answer is not a gap.
assert.equal(decideDispatch({ ...base, served: null }).dispatch, false, "an unreadable served commit is not a gap");
assert.equal(decideDispatch({ ...base, main: null }).dispatch, false, "an unreadable main is not a gap");
assert.equal(decideDispatch({ ...base, served: base.main }).dispatch, false, "nothing to do when production already serves main");

// 2. Never dispatch into an in-flight deploy.
assert.equal(decideDispatch({ ...base, deployInFlight: true }).dispatch, false, "no second window on top of one");

// 3. Never re-dispatch a commit whose deploy attempt failed.
assert.equal(decideDispatch({ ...base, lastAttemptOnTarget: "failure" }).dispatch, false, "a broken deploy is not a missing one");

// 4. The daily ceiling.
assert.equal(decideDispatch({ ...base, shippedDispatchesLast24h: MAX_DISPATCHES_PER_DAY }).dispatch, false, "the ceiling stops it");
assert.equal(decideDispatch({ ...base, shippedDispatchesLast24h: MAX_DISPATCHES_PER_DAY - 1 }).dispatch, true, "one below the ceiling still dispatches");

// 5. Never into an elevated window, and never when the window cannot be judged.
assert.equal(decideDispatch({ ...base, errorRatePct: ELEVATED_ERROR_RATE_PCT + 0.1 }).dispatch, false, "an elevated hour is not a deploy window");
assert.equal(decideDispatch({ ...base, errorRatePct: null }).dispatch, false, "an unreadable error rate is not a safe window");

// Every refusal names its reason, so a red run is not a shrug.
for (const input of [
  { ...base, served: null },
  { ...base, served: base.main },
  { ...base, deployInFlight: true },
  { ...base, lastAttemptOnTarget: "failure" },
  { ...base, shippedDispatchesLast24h: MAX_DISPATCHES_PER_DAY },
  { ...base, errorRatePct: 9 },
  { ...base, errorRatePct: null },
]) {
  const decision = decideDispatch(input);
  assert.equal(decision.dispatch, false);
  assert.ok(decision.reason.length > 20, "a refusal must say why: " + decision.reason);
}

console.log("dispatch-if-unshipped: ok — five guards, each asserted");
