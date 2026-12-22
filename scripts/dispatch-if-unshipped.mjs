#!/usr/bin/env node
/**
 * Report the deploy that is due when production has stopped serving main.
 *
 * This used to dispatch deploy-cloudflare itself. That was wrong: the owner asked on 2026-12-16
 * that merging stop deploying until he says the word, and the hold was implemented by deleting the
 * deploy workflow's push trigger - which stopped the accident and left this alarm dispatching a
 * deploy every half hour by another road. A hold that one cron can walk around is not a hold.
 *
 * So the effect changed and the detection did not. Same job, same cron, same freshness check, same
 * guards in scripts/lib/dispatch-decision.mjs. Where it used to dispatch, it now keeps ONE open
 * issue labelled `deploy-needed` carrying main's tip, the commit production serves, this run's URL,
 * and what the guards say about whether a dispatch would be safe right now. When production serves
 * main again the issue closes itself.
 *
 * The deploy workflow's workflow_dispatch trigger is untouched: a deliberate dispatch still deploys.
 *
 * Two things this must never become:
 *   - silent. If the issue cannot be written the run fails with ::error. A notifier that cannot
 *     notify is the same defect as a deploy that cannot deploy, and both look green from outside.
 *   - a firehose. One issue, updated in place, closed when the gap closes. Not one per run.
 */
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

import { decideDispatch } from "./lib/dispatch-decision.mjs";

const REPO = process.env.GITHUB_REPOSITORY ?? "zikrmediaofficial-Main/Zikr";
const API = "https://api.github.com";
const TOKEN = process.env.GH_TOKEN;
const BASE_URL = process.env.SERVED_BASE_URL ?? "https://zikrmediaofficial.dpdns.org";
const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const CF_ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const RUN_URL = process.env.GITHUB_RUN_ID ? `https://github.com/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;

/** The one label that marks the single open deploy-due issue. */
const ISSUE_LABEL = "deploy-needed";

if (!TOKEN) {
  console.error("[dispatch] GH_TOKEN is not set; cannot read the gap or file the issue.");
  process.exit(1);
}

const headers = { Authorization: `Bearer ${TOKEN}`, Accept: "application/vnd.github+json" };

async function gh(path, init = {}) {
  const response = await fetch(`${API}/repos/${REPO}${path}`, {
    ...init,
    headers: { ...headers, ...(init.body ? { "Content-Type": "application/json" } : {}) },
  });
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${path} -> HTTP ${response.status} ${await response.text()}`);
  return response.status === 204 ? null : response.json();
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
  const query = `{ viewer { accounts(filter:{accountTag:"${CF_ACCOUNT}"}) { workersInvocationsAdaptive(limit:100, filter:{datetime_gte:"${start.toISOString()}", datetime_lt:"${end.toISOString()}"}) { sum { requests errors } } } } }`;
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
const dispatchesLast24h = dispatchesInWindow.filter(dispatchedByAutomation).length;
const manualDispatchesLast24h = dispatchesInWindow.length - dispatchesLast24h;
// "The last deploy attempt on this commit" - the newest run whose head is main's tip.
const attemptOnTarget = main ? runs.find((run) => run.head_sha === main) : undefined;
const lastAttemptOnTarget = attemptOnTarget
  ? attemptOnTarget.conclusion === "failure" ? "failure" : attemptOnTarget.conclusion === "success" ? "success" : "none"
  : "none";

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
console.log(`[dispatch] a dispatch would be: ${decision.dispatch ? "allowed" : "held"} — ${decision.reason}`);

const gap = Boolean(served && main && served !== main);

/** The label has to exist before an issue can carry it, and an unknown label is dropped in silence. */
async function ensureLabel() {
  try {
    await gh(`/labels/${ISSUE_LABEL}`);
    return;
  } catch (error) {
    if (!String(error.message).includes("HTTP 404")) throw error;
  }
  await gh("/labels", {
    method: "POST",
    body: JSON.stringify({
      name: ISSUE_LABEL,
      color: "B60205",
      description: "Production is behind main and a deploy is owed. Kept open and updated by served-commit-dispatch.",
    }),
  });
}

async function openDeployIssue() {
  const issues = await gh(`/issues?labels=${ISSUE_LABEL}&state=open&per_page=10`);
  return Array.isArray(issues) ? issues.find((issue) => !issue.pull_request) ?? null : null;
}

function issueBody({ served, main, decision, attemptOnTarget }) {
  const newest = attemptOnTarget
    ? `The newest deploy run on this commit is [${attemptOnTarget.id} on ${attemptOnTarget.head_sha.slice(0, 8)}](${attemptOnTarget.html_url}) at ${attemptOnTarget.created_at}, ${attemptOnTarget.status}/${attemptOnTarget.conclusion ?? "running"}.`
    : "No deploy run exists on this commit yet.";
  return [
    `Production serves \`${served.slice(0, 8)}\`; main is \`${main.slice(0, 8)}\`. A deploy is owed.`,
    "",
    "**Nothing was dispatched by this workflow.** Deploys are held for the owner's word (2026-12-16), so this issue is the record that one is owed rather than a request for the pipeline to open a window on its own.",
    "",
    `**What the deploy guards say right now:** a dispatch would be ${decision.dispatch ? "**allowed**" : "**held**"} — ${decision.reason}.`,
    "",
    newest,
    "",
    RUN_URL ? `This update came from [the served-commit dispatch run](${RUN_URL}).` : "This update came from the served-commit dispatch run.",
    "",
    "The issue is edited in place on each half-hourly run of `.github/workflows/served-commit-dispatch.yml` and closes itself once production serves main again. Close it by hand only if a deploy is deliberately not owed.",
  ].join("\n");
}

async function recordGap() {
  await ensureLabel();
  const body = issueBody({ served, main, decision, attemptOnTarget });
  const title = `Deploy due: production serves ${served.slice(0, 8)}, main is ${main.slice(0, 8)}`;
  const existing = await openDeployIssue();
  if (existing) {
    await gh(`/issues/${existing.number}`, { method: "PATCH", body: JSON.stringify({ title, body }) });
    console.log(`[dispatch] deploy-due issue #${existing.number} updated.`);
    return;
  }
  const created = await gh("/issues", { method: "POST", body: JSON.stringify({ title, body, labels: [ISSUE_LABEL] }) });
  console.log(`[dispatch] deploy-due issue #${created.number} opened: ${created.html_url}`);
}

async function closeGap() {
  const existing = await openDeployIssue();
  if (!existing) return;
  await gh(`/issues/${existing.number}/comments`, {
    method: "POST",
    body: JSON.stringify({
      body: `Production serves \`${served.slice(0, 8)}\` and main is \`${main.slice(0, 8)}\`; the gap is closed.${RUN_URL ? ` Checked by [this run](${RUN_URL}).` : ""}`,
    }),
  });
  await gh(`/issues/${existing.number}`, { method: "PATCH", body: JSON.stringify({ state: "closed", state_reason: "completed" }) });
  console.log(`[dispatch] deploy-due issue #${existing.number} closed: production serves main again.`);
}

if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import("node:fs");
  const headline = gap
    ? `### Deploy owed: production serves \`${served.slice(0, 8)}\`, main is \`${main.slice(0, 8)}\``
    : "### Served-commit dispatch: nothing owed";
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `${headline}\n\nNothing was dispatched. A dispatch would be ${decision.dispatch ? "allowed" : "held"}: ${decision.reason}\n`,
  );
}

try {
  if (gap) {
    // A gap is recorded whether or not a dispatch would be safe right now. The guards exist to
    // protect a deploy window, and this is not one: an issue costs nothing and is exactly what
    // should be raised when a deploy is held, broken, or over its ceiling.
    console.log(`::warning title=Production is behind main::production serves ${served.slice(0, 8)} and main is ${main.slice(0, 8)}; recording it on the deploy-due issue, nothing dispatched`);
    await recordGap();
  } else {
    // served === main (or nothing readable to compare): the issue, if any, is no longer owed.
    if (served && main) await closeGap();
  }
} catch (error) {
  // Loud on purpose. A notifier that cannot notify looks exactly like a repository with nothing to
  // report, and that is how the gap in this file's history stayed invisible for hours.
  console.error(`::error title=The deploy-due issue could not be written::${error.message}`);
  process.exit(1);
}
