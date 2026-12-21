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

import { decideDispatch, holdGapMessage } from "./lib/dispatch-decision.mjs";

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

/**
 * Every deploy run the decision needs, not the first page of them.
 *
 * This used to ask for one page of 20 and treat that page as the count. On 2026-12-20 it reported
 * `dispatches24h=20` - which is the page size - while the true count in the same window was 28.
 * A measurement that reads the same at 20 and at 200 is not a measurement, so the count now pages
 * until it has covered the window rather than until it has filled a page.
 */
const DAY_MS = 24 * 3600_000;

async function deployRuns({ perPage = 100, maxPages = 5 } = {}) {
  const collected = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const data = await gh(`/actions/workflows/deploy-cloudflare.yml/runs?per_page=${perPage}&page=${page}`);
    const runs = data.workflow_runs ?? [];
    collected.push(...runs);
    const oldest = runs[runs.length - 1];
    if (!oldest || runs.length < perPage) break;
    if (new Date(oldest.created_at).getTime() < Date.now() - DAY_MS) break;
  }
  return collected;
}

/** A dispatch a workflow made, as opposed to one a lane or a person made. */
const AUTOMATION_LOGIN = "github-actions[bot]";

function dispatchedByAutomation(run) {
  const login = run.triggering_actor?.login ?? run.actor?.login ?? "";
  return login === AUTOMATION_LOGIN;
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
const dayAgo = Date.now() - DAY_MS;
const dispatchesInWindow = runs.filter(
  (run) => run.event === "workflow_dispatch" && new Date(run.created_at).getTime() > dayAgo,
);
// The ceiling restrains this alarm, so it counts this alarm's kind of dispatch. Manual dispatches
// by lanes and people are reported beside it and are not spent against it.
const dispatchesLast24h = dispatchesInWindow.filter(dispatchedByAutomation).length;
const manualDispatchesLast24h = dispatchesInWindow.length - dispatchesLast24h;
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
  dispatchesLast24h,
  manualDispatchesLast24h,
  errorRatePct,
});

console.log(`[dispatch] served=${served?.slice(0, 8) ?? "unreadable"} main=${main?.slice(0, 8) ?? "unreadable"} inFlight=${inFlight} automaticDispatches24h=${dispatchesLast24h} manualDispatches24h=${manualDispatchesLast24h} errorRate=${errorRatePct ?? "unreadable"}`);
console.log(`[dispatch] decision: ${decision.dispatch ? "DISPATCH" : "hold"} — ${decision.reason}`);

if (!decision.dispatch) {
  // A hold is a report, not a failure: the gap is real but this is not the moment.
  //
  // But a hold while production is behind main is work that is owed and not being done, and until
  // 2026-12-20 it left the run plain green with the reason buried in a log line. The automatic path
  // was off all afternoon and every run said success. So a hold that leaves a real gap carries a
  // warning annotation, where the run list shows it, and a hold with nothing to do stays quiet.
  const gapRemains = Boolean(served && main && served !== main);
  const gapMessage = holdGapMessage({ served, main, reason: decision.reason, newestDeploy: runs[0] });
  if (gapRemains) {
    console.log(`::warning title=Served-commit dispatch held::${decision.reason}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    const headline = gapRemains
      ? `### Served-commit dispatch: HELD with production behind main\n\nProduction serves \`${served.slice(0, 8)}\`, main is \`${main.slice(0, 8)}\`. Nothing was dispatched.`
      : "### Served-commit dispatch: hold";
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${headline}\n\n${decision.reason}\n`);
  }
  // A hold that leaves production behind main FAILS the run. The ceiling is the right decision and
  // stays; the silence was the defect. See holdGapMessage in scripts/lib/dispatch-decision.mjs for
  // why this is a red run rather than a tracking issue.
  if (gapMessage) {
    console.error(`::error title=Production is behind main and no deploy was dispatched::${gapMessage}`);
    process.exit(1);
  }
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
