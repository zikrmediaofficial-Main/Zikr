#!/usr/bin/env node
/**
 * Dispatch the deploy when production has stopped serving main, and only then, and only when it is
 * safe to open a deploy window.
 *
 * The served-commit check has existed since 2026-12-17 and it fired correctly at 15:02 on
 * 2026-12-18 - and nothing happened for half an hour, because nothing was wired to it. A check
 * nobody acts on produces a red line and a shrug, which is worse than no check: it looks like
 * coverage.
 *
 * This closes that loop without adding a push trigger. The reasoning, the five guards and their
 * thresholds live in scripts/lib/dispatch-decision.mjs where a test can exercise them.
 */
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

import { appendFileSync } from "node:fs";
import { buildDispatchSummary, countShipped, decideDispatch, deployStepsShipped, MAX_DISPATCHES_PER_DAY } from "./lib/dispatch-decision.mjs";

const REPO = process.env.GITHUB_REPOSITORY ?? "zikrmediaofficial-Main/Zikr";
const API = "https://api.github.com";
const TOKEN = process.env.GH_TOKEN;
const BASE_URL = process.env.SERVED_BASE_URL ?? "https://zikrmediaofficial.dpdns.org";
const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const CF_ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;

if (!TOKEN) {
  console.error("[dispatch] GH_TOKEN is not set; cannot read or dispatch.");
  process.exit(1);
}

const headers = { Authorization: `Bearer ${TOKEN}`, Accept: "application/vnd.github+json" };

async function gh(path) {
  const response = await fetch(`${API}/repos/${REPO}${path}`, { headers });
  if (!response.ok) throw new Error(`${path} -> HTTP ${response.status}`);
  return response.json();
}

/** Production's served commit, or null when the answer cannot be read. */
async function servedCommit() {
  try {
    const response = await fetch(`${BASE_URL}/api/health`, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; zikr-served-commit-dispatch)" },
    });
    if (!response.ok) return null;
    const body = await response.json();
    return typeof body?.commit === "string" && body.commit.length >= 7 ? body.commit : null;
  } catch {
    return null;
  }
}

async function mainTip() {
  try {
    return (await gh("/commits/main")).sha ?? null;
  } catch {
    return null;
  }
}

async function deployRuns(perPage = 20) {
  const data = await gh(`/actions/workflows/deploy-cloudflare.yml/runs?per_page=${perPage}`);
  return data.workflow_runs ?? [];
}

/**
 * The zone's error rate for the last completed hour.
 *
 * A completed hour, not the current one: the same bucket that reads 0% at ten past will read 6%
 * when it closes, and a decision taken on a partial hour is a decision on a number that is still
 * filling. Null when it cannot be read, which the decision treats as "not a safe window".
 */
async function lastHourErrorRate() {
  if (!CF_TOKEN || !CF_ACCOUNT) return null;
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours()));
  const start = new Date(end.getTime() - 3600_000);
  const query = `{ viewer { accounts(filter:{accountTag:"${CF_ACCOUNT}"}) { workersInvocationsAdaptive(limit:100, filter:{datetime_geq:"${start.toISOString()}", datetime_lt:"${end.toISOString()}"}) { sum { requests errors } } } } }`;
  try {
    const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${CF_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    const body = await response.json();
    const rows = body?.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive;
    if (!Array.isArray(rows)) return null;
    const requests = rows.reduce((total, row) => total + (row.sum?.requests ?? 0), 0);
    const errors = rows.reduce((total, row) => total + (row.sum?.errors ?? 0), 0);
    if (requests === 0) return null;
    return Number(((errors / requests) * 100).toFixed(2));
  } catch {
    return null;
  }
}

const [served, main, runs, errorRatePct] = await Promise.all([
  servedCommit(),
  mainTip(),
  deployRuns(),
  lastHourErrorRate(),
]);

const inFlight = runs.some((run) => run.status === "queued" || run.status === "in_progress");
const dayAgo = Date.now() - 24 * 3600_000;
const dispatchesInWindow = runs.filter(
  (run) => run.event === "workflow_dispatch" && new Date(run.created_at).getTime() > dayAgo,
);
// What the ceiling counts: dispatches whose deploy steps actually put code on Cloudflare. An
// attempt that failed in the gate deployed nothing, and counting it spends the ceiling on a failure.
const shippedFlags = await Promise.all(dispatchesInWindow.map((run) => shippedFromSteps(run)));
const shippedDispatchesLast24h = shippedFlags.filter((flag) => flag === "shipped").length;
const dispatchesLast24h = dispatchesInWindow.length;
// "The last deploy attempt on this commit" - the newest run whose head is main's tip.
const attemptOnTarget = main
  ? runs.find((run) => run.head_sha === main)
  : undefined;
const lastAttemptOnTarget = attemptOnTarget
  ? attemptOnTarget.conclusion === "failure" ? "failure" : attemptOnTarget.conclusion === "success" ? "success" : "none"
  : "none";

/**
 * Did the attempt's own deploy steps ship, whatever its run conclusion says?
 *
 * A run's conclusion summarises every step in it. The steps that put code on Cloudflare are named
 * "Deploy", "Deploy the admin worker" and "Deploy the cron-trigger worker"; everything after them -
 * the load check, the contrast sweep, the 390px smoke - is verification. On 2026-12-18 a run on
 * f104631b shipped the commit and then failed the smoke, and the run read `failure`. This asks the
 * narrower question the rule needs: did the deploy steps succeed?
 */

/**
 * Did this run's deploy steps put code on Cloudflare, whatever the run's conclusion says?
 *
 * The counter needs this for every dispatch in the window, not only for the newest attempt, so it
 * asks the deploy steps directly. A run that failed in the gate has no deploy steps at all and is
 * not-shipped; a run that deployed and then failed a smoke assertion is shipped.
 */
async function shippedFromSteps(run) {
  if (!run) return "unknown";
  if (run.conclusion === null || run.conclusion === undefined) return "unknown";
  try {
    const data = await gh(`/actions/runs/${run.id}/jobs`);
    const steps = (data.jobs ?? []).flatMap((job) => job.steps ?? []);
    return deployStepsShipped(steps);
  } catch {
    return "unknown";
  }
}

async function deployOutcomeOf(run) {
  if (!run || run.conclusion !== "failure") return "unknown";
  try {
    const data = await gh(`/actions/runs/${run.id}/jobs`);
    const steps = (data.jobs ?? []).flatMap((job) => job.steps ?? []);
    const deploySteps = steps.filter(
      (step) => typeof step.name === "string" && (step.name === "Deploy" || step.name.startsWith("Deploy the ")),
    );
    if (deploySteps.length === 0) return "unknown";
    return deploySteps.every((step) => step.conclusion === "success") ? "shipped" : "not-shipped";
  } catch {
    // Unreadable is unknown, and unknown is not shipped: the rule below refuses on it.
    return "unknown";
  }
}

const deployOutcome = await deployOutcomeOf(attemptOnTarget);

const decision = decideDispatch({
  served,
  main,
  deployInFlight: inFlight,
  lastAttemptOnTarget,
  deployOutcome,
  shippedDispatchesLast24h,
  errorRatePct,
});

console.log(`[dispatch] served=${served?.slice(0, 8) ?? "unreadable"} main=${main?.slice(0, 8) ?? "unreadable"} inFlight=${inFlight} shipped24h=${shippedDispatchesLast24h} attempts24h=${dispatchesLast24h} errorRate=${errorRatePct ?? "unreadable"}`);
console.log(`[dispatch] decision: ${decision.dispatch ? "DISPATCH" : "hold"} — ${decision.reason}`);

// The hold has to be visible where a person looks, not only in a log nobody opens. A dispatcher that
// quietly holds while production falls behind is the same defect as an export that quietly wrote
// nothing: the mechanism that is supposed to carry the work has stopped and only its own log says so.
{
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    try {
      appendFileSync(
        summaryPath,
        buildDispatchSummary({
          served,
          main,
          shipped: shippedDispatchesLast24h,
          attempts: dispatchesLast24h,
          ceiling: MAX_DISPATCHES_PER_DAY,
          reason: decision.reason,
          dispatched: decision.dispatch,
        }),
      );
    } catch {
      // A summary write that fails is not a reason to fail the dispatch decision.
    }
  }
}

if (!decision.dispatch) {
  // A hold is a report, not a failure: the gap is real but this is not the moment. The summary line
  // above is what makes the hold visible; this only ends the run without dispatching.
  process.exit(0);
}

const response = await fetch(`${API}/repos/${REPO}/actions/workflows/deploy-cloudflare.yml/dispatches`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify({ ref: "main" }),
});
if (response.status !== 204) {
  console.error(`[dispatch] dispatch failed: HTTP ${response.status} ${await response.text()}`);
  process.exit(1);
}
console.log("[dispatch] deploy-cloudflare dispatched on main.");
