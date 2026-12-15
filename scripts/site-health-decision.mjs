#!/usr/bin/env node
/**
 * What a site-health run should do, given its own probe and what the previous run's steps say.
 *
 * This lived in bash and the bash could not read history, so the run died on `gh api` with no
 * token, the alert step was guarded by `if` instead of `always()`, and the SITE DOWN issue path
 * was dead: eight red runs on 2026-12-15, every one with a healthy probe, and nothing told
 * anyone. The decision is a function now because the three cases that matter are easy to get
 * wrong and impossible to test inside a workflow step.
 *
 * The inputs, and why each one is the step it is:
 *   verdict         this run's classification, from the probe step (ok, edge_challenge,
 *                   plan_limit, worker_unhealthy, edge_unhealthy, ...).
 *   previousProbe   what the PREVIOUS completed run's probe actually concluded. A probe step
 *                   fails only when the step itself died (auth, tool, network); a bad verdict
 *                   leaves the probe step green and fails the separate fail step. So this is
 *                   read from the previous run's fail step and probe step, never from the job
 *                   conclusion - a monitor failure must not be counted as an outage.
 *   streakAvailable false when the lookup itself failed. "I could not tell" is not "the site is
 *                   down", and it is also not "the site is fine": it fails the run as a monitor
 *                   failure and never reaches the alert branch.
 */

/** @typedef {"ok" | "edge_challenge" | "plan_limit" | "worker_unhealthy" | "edge_unhealthy" | "other"} Verdict */
/** @typedef {"failed_probe" | "ok" | "monitor_error" | "none"} PreviousProbe */

export const ACTIONS = ["ok", "filtered", "quiet_failure", "alert", "monitor_failure"];

/**
 * @param {{ verdict: string, previousProbe: string, streakAvailable?: boolean }} input
 * @returns {{ action: string, shouldFail: boolean, shouldAlert: boolean, reason: string }}
 */
export function decideSiteHealth({ verdict, previousProbe, streakAvailable = true }) {
  if (!streakAvailable) {
    return {
      action: "monitor_failure",
      shouldFail: true,
      shouldAlert: false,
      reason:
        "the previous run's steps could not be read, so this run cannot tell a first failure from a second. " +
        "That is a monitor failure, not evidence about the site, and it never opens a SITE DOWN issue.",
    };
  }

  if (verdict === "ok") {
    return { action: "ok", shouldFail: false, shouldAlert: false, reason: "both probes answered normally." };
  }

  if (verdict === "edge_challenge") {
    return {
      action: "filtered",
      shouldFail: false,
      shouldAlert: false,
      reason: "the runner was filtered by the edge. That is evidence about the runner, not about the site.",
    };
  }

  // From here the probe genuinely failed. Whether this is the second in a row is the only
  // question left, and the previous run's probe is the whole state.
  if (previousProbe === "failed_probe") {
    return {
      action: "alert",
      shouldFail: true,
      shouldAlert: true,
      reason: "two genuine probe failures in a row (" + verdict + " now, one before), which is the threshold.",
    };
  }

  if (previousProbe === "monitor_error") {
    return {
      action: "quiet_failure",
      shouldFail: true,
      shouldAlert: false,
      reason:
        "the previous run failed inside the monitor, not at the probe, so this is the first genuine failure - one, not two.",
    };
  }

  // previousProbe "ok" or "none": a first failure, or the first run we have seen.
  return {
    action: "quiet_failure",
    shouldFail: true,
    shouldAlert: false,
    reason: "first genuine probe failure in a row (" + verdict + "); a blip fails once and says nothing.",
  };
}

/**
 * Read the previous completed run's steps into the one value the decision needs.
 *
 * The fail step is the honest record of a bad verdict: it runs only when the probe was unhealthy
 * and it is what made the run red. The probe step failing means the step itself died, which is a
 * monitor error and must not be counted as an outage - that distinction is the whole reason this
 * function exists rather than reading the job conclusion.
 */
export function previousProbeFromSteps(steps) {
  const list = Array.isArray(steps) ? steps : [];
  const probe = list.find((s) => s?.name === "Probe the site");
  const failStep = list.find((s) => s?.name === "Fail the run when the site is not healthy");
  if (!probe && !failStep) return "none";
  if (failStep?.conclusion === "failure") return "failed_probe";
  if (probe && probe.conclusion && probe.conclusion !== "success" && probe.conclusion !== "skipped") {
    return "monitor_error";
  }
  return "ok";
}

/** The command line, so the workflow stays a thin shell. */
if (process.argv[1] && process.argv[1].endsWith("site-health-decision.mjs")) {
  const verdict = process.env.VERDICT || "other";
  const previousProbe = process.env.PREVIOUS_PROBE || "none";
  const streakAvailable = process.env.STREAK_AVAILABLE !== "false";
  const decision = decideSiteHealth({ verdict, previousProbe, streakAvailable });
  const lines = [
    "verdict=" + verdict,
    "previous_probe=" + previousProbe,
    "streak_available=" + String(streakAvailable),
    "action=" + decision.action,
    "should_fail=" + String(decision.shouldFail),
    "should_alert=" + String(decision.shouldAlert),
    "reason=" + decision.reason,
  ];
  console.log(lines.join("\n"));
  if (process.env.GITHUB_OUTPUT) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join("\n") + "\n");
  }
}
