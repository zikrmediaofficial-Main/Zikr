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
 * The ceiling counts DEPLOYS THAT SHIPPED, not dispatches attempted.
 *
 * A guard that counts attempts is exhausted by failure: the more the deploy path breaks, the less it
 * is allowed to retry, which is exactly backwards. On 2026-12-19 this counter reached 20 against a
 * ceiling of 2 while production had moved twice, because three attempts had failed in the deploy
 * job's own environment (a missing ffmpeg, a missing ffprobe, a register field) and every one of
 * them counted as if it had shipped. The dispatcher then held every tick, and the only thing that
 * moved production was a person dispatching by hand.
 *
 * The number is still 2: this is a correction to what is counted, not a raised ceiling.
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
 * @param {number} input.shippedDispatchesLast24h  deploy dispatches in the last 24 hours whose deploy
 *   steps actually succeeded. Attempts that failed at the gate are not deploys and do not spend the
 *   ceiling.
 * @param {number|null} input.errorRatePct  zone error rate for the last completed hour, null if unreadable
 * @returns {{dispatch: boolean, reason: string}}
 */
export function decideDispatch({
  served,
  main,
  deployInFlight,
  lastAttemptOnTarget,
  deployOutcome = "unknown",
  shippedDispatchesLast24h,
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
  if (shippedDispatchesLast24h >= MAX_DISPATCHES_PER_DAY) {
    return { dispatch: false, reason: `already ${shippedDispatchesLast24h} deploys shipped in the last 24 hours (ceiling ${MAX_DISPATCHES_PER_DAY}); reporting the gap rather than opening another window` };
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
 * Did a run's deploy steps put code on Cloudflare? Pure, so the counting rule can be asserted
 * without the API.
 *
 * A run that failed in the gate has no deploy steps at all: it deployed nothing. A run that
 * deployed and then failed a smoke assertion is shipped. This is the distinction the ceiling needs.
 */
export function deployStepsShipped(steps) {
  const deploySteps = (steps ?? []).filter(
    (step) => typeof step?.name === "string" && (step.name === "Deploy" || step.name.startsWith("Deploy the ")),
  );
  if (deploySteps.length === 0) return "not-shipped";
  return deploySteps.every((step) => step.conclusion === "success") ? "shipped" : "not-shipped";
}

/** How many of these outcomes actually shipped. Attempts that deployed nothing do not count. */
export function countShipped(outcomes) {
  return (outcomes ?? []).filter((outcome) => outcome === "shipped").length;
}

/**
 * The step-summary lines for a decision, so the hold is visible where a person looks.
 *
 * Pure and asserted, because a summary that says nothing is how a dispatcher holds for a day while
 * production falls behind and every run looks fine from outside.
 */
export function buildDispatchSummary({ served, main, shipped, attempts, ceiling, reason, dispatched }) {
  const short = (sha) => (typeof sha === "string" && sha.length >= 8 ? sha.slice(0, 8) : "unreadable");
  const lines = [
    `### Served-commit dispatch: ${dispatched ? "DISPATCHED" : "HELD"}`,
    "",
    `- served \`${short(served)}\`, main \`${short(main)}\``,
    `- deploys shipped in the last 24h: **${shipped}** of a ceiling of ${ceiling} (attempts in the window: ${attempts})`,
    `- decision: ${reason}`,
  ];
  if (!dispatched && served && main && served !== main) {
    lines.push(
      "",
      "**Production is behind main and this run did not dispatch.** The served-commit check reports the same gap; the two are one fact, not two.",
    );
  }
  return lines.join("\n") + "\n";
}
