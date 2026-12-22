/**
 * Whether the served-commit gap should be closed by dispatching a deploy, as a pure decision.
 *
 * The deploy is manual on purpose: every deploy window is what pushes the public Worker over its
 * CPU limit - 0.2 to 1% of requests fail in quiet hours against 10.9% inside a window on
 * 2026-12-18. So an alarm that can deploy has to be more careful than a person with the same
 * authority, not less, and the care is written here as conditions rather than living in somebody's
 * head.
 *
 * Every input is a fact somebody else established; this function decides nothing on its own.
 */
/**
 * How many deploy windows this alarm may open in a day.
 *
 * It counts **automatic** dispatches only - the ones a workflow made, including this one. Until
 * 2026-12-20 it counted every `workflow_dispatch` deploy run, so twenty-four dispatches made by
 * lanes and people through the afternoon exhausted a ceiling meant to restrain the alarm, and the
 * alarm then reported green while production stayed behind main. A guard that counts other
 * people's manual work against its own budget is not a guard, it is a queue.
 */
export const MAX_DISPATCHES_PER_DAY = 2;
/** Quiet hours measured 0.2-1.0% on 2026-12-18; a deploy window measured 10.9%. */
export const ELEVATED_ERROR_RATE_PCT = 2;

/**
 * @param {object} input
 * @param {string|null} input.served        commit production reports, or null when unreadable
 * @param {string|null} input.main          main's tip, or null when unreadable
 * @param {boolean} input.deployInFlight    a deploy run is queued or running
 * @param {"unknown"|"none"|"success"|"failure"} input.lastAttemptOnTarget  last deploy attempt on main's tip
 * @param {"unknown"|"shipped"|"not-shipped"} [input.deployOutcome]  whether that attempt's deploy steps themselves
 *   succeeded, when the attempt's run conclusion is failure. The run's conclusion is a summary of every step
 *   in it; a post-deploy smoke assertion at 390px is not a deploy that failed to ship.
 * @param {number} input.dispatchesLast24h  automatic deploy dispatches in the last 24 hours: the ones a
 *   workflow made. Manual dispatches by lanes and people are not counted against this ceiling.
 * @param {number} [input.manualDispatchesLast24h]  manual dispatches in the same window, reported in the
 *   reason so a hold says what it saw and whose it was.
 * @param {number|null} input.errorRatePct  zone error rate for the last completed hour, null if unreadable
 * @returns {{dispatch: boolean, reason: string}}
 */
export function decideDispatch({
  served,
  main,
  deployInFlight,
  lastAttemptOnTarget,
  deployOutcome = "unknown",
  dispatchesLast24h,
  manualDispatchesLast24h = 0,
  errorRatePct,
}) {
  // 1. An unreadable answer is not a gap. A quota page or a 5xx says nothing about what shipped.
  if (!served || !main) {
    return { dispatch: false, reason: "the served commit or main could not be read; an unreadable answer is not a gap" };
  }
  if (served === main) {
    return { dispatch: false, reason: "production already serves main's tip" };
  }
  // 2. Never dispatch while a deploy is in flight: it would queue a second window on top of one.
  if (deployInFlight) {
    return { dispatch: false, reason: "a deploy run is already queued or running" };
  }
  // 3. Never re-dispatch a commit whose own deploy FAILED TO SHIP. That is a broken deploy, not a
  //    missing one, and retrying it automatically is a loop with a production side effect.
  //
  //    The test is the deploy steps' own outcome, not the run's conclusion. On 2026-12-18 a run on
  //    f104631b shipped the commit and then failed a 390px smoke assertion in a later step; the run
  //    read `failure`, this rule read that as "a broken deploy", and the commit was frozen out of the
  //    automatic path forever by a drawer that does not open without JavaScript. A run's conclusion is
  //    a summary of every step in it, and a summary is exactly what must not decide this.
  if (lastAttemptOnTarget === "failure" && deployOutcome !== "shipped") {
    return { dispatch: false, reason: "the last deploy attempt on this commit did not ship (deploy steps: " + deployOutcome + "); that is a broken deploy, not a missing one" };
  }
  // 4. A hard ceiling, because the fifth deploy window on a bad afternoon is worse for readers than
  //    the gap it would close.
  if (dispatchesLast24h >= MAX_DISPATCHES_PER_DAY) {
    const manual = manualDispatchesLast24h > 0
      ? `; ${manualDispatchesLast24h} manual ${manualDispatchesLast24h === 1 ? "dispatch" : "dispatches"} in the same window are not counted against it`
      : "";
    return { dispatch: false, reason: `already ${dispatchesLast24h} automatic deploy ${dispatchesLast24h === 1 ? "dispatch" : "dispatches"} in the last 24 hours (ceiling ${MAX_DISPATCHES_PER_DAY})${manual}; reporting the gap rather than opening another window` };
  }
  // 5. Never deploy into an elevated window: the deploy is what pushes the Worker over its limit.
  if (errorRatePct === null || errorRatePct === undefined) {
    return { dispatch: false, reason: "the zone's error rate could not be read, so the window cannot be judged safe" };
  }
  if (errorRatePct > ELEVATED_ERROR_RATE_PCT) {
    return { dispatch: false, reason: `the last completed hour is at ${errorRatePct}% errors, above the ${ELEVATED_ERROR_RATE_PCT}% ceiling; deploying now would deepen the window` };
  }
  return { dispatch: true, reason: `production serves ${served.slice(0, 8)} and main is ${main.slice(0, 8)}; the last hour is at ${errorRatePct}% errors and no deploy is in flight` };
}

/**
 * What a hold says when production is behind main and nothing was dispatched.
 *
 * A hold is the right decision and it stays a hold: the ceiling of two automatic dispatches a day is
 * a guard against a deploy storm and it is not being raised. What was wrong was that the hold left
 * the run green with its reason in a log line, so a real gap - production serving an older commit
 * than main, with nothing red and nothing queued - read exactly like a quiet half hour. On
 * 2026-12-21 that state sat for twenty minutes while every lane watching the deploy assumed it was
 * fine.
 *
 * So the run now fails with the gap in the message: which commit is served, which is main's tip, how
 * long the newest deploy attempt has been behind, and the count that stopped it. A red scheduled
 * workflow is something the alarm lane already watches; a tracking issue would be a second surface
 * with its own closing discipline, and this condition closes itself the moment a deploy on the tip
 * ships. Each failure also carries that half hour's numbers, so the run history is the length of the
 * gap rather than a single edited line.
 *
 * A hold with nothing to do - production already serves main's tip, or the gap cannot be judged -
 * returns null and the run stays quiet. Only a hold that leaves a real gap is loud.
 */
export function holdGapMessage({ served, main, reason, newestDeploy }) {
  if (!served || !main || served === main) return null;
  const last = newestDeploy
    ? `the newest deploy run is ${newestDeploy.id} on ${String(newestDeploy.head_sha ?? "").slice(0, 8)} at ${newestDeploy.created_at}`
    : "there is no deploy run in the window to point at";
  return `production serves ${served.slice(0, 8)} and main is ${main.slice(0, 8)}, and nothing was dispatched: ${reason}. ${last}.`;
}
