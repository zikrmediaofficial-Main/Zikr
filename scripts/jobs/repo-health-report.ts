/**
 * The three repository rules that a machine can hold, reported rather than enforced.
 *
 * Rules 1, 3 and 4 in docs/OPERATING_RULES.md:
 *   1. merge as you go       - name pull requests older than the window
 *   3. main is green, always - read the check runs on main's tip
 *   4. no orphan branches    - name branches whose pull request is merged or closed
 *
 * Why a report and not a block: each of these is a habit, and a hard block teaches
 * the wrong correction. Blocking on pull-request age produces later pull requests,
 * not smaller ones. Blocking on a red main is already what branch protection does;
 * what was missing on 2026-12-15 was anyone noticing for two days. So this job's
 * value is the sentence it puts in front of a person, and its red run is the alarm.
 *
 * One issue per prefix, commented on while the condition persists, closed by a later
 * clean run - the same shape as the workers quota alert and the site health check.
 *
 * Env: GH_TOKEN or GITHUB_TOKEN, GITHUB_REPOSITORY.
 * Optional: REPO_HEALTH_PR_AGE_DAYS (default 3), REPO_HEALTH_BRANCH_GRACE_DAYS (default 7).
 */
import { pathToFileURL } from "node:url";
import { githubIssueChannelAvailable, openOrUpdateIssue } from "./github-issue-channel";
import { appendStepSummary } from "../lib/guard-step-summary.mjs";

const API = "https://api.github.com/repos/";
const MAIN_RED_PREFIX = "MAIN RED:";
const STALE_PR_PREFIX = "PR QUEUE:";
const ORPHAN_BRANCH_PREFIX = "ORPHAN BRANCHES:";

let failureReported = false;
const safeWorkflowCommand = (value: string) => String(value)
  .replace(/%/g, "%25")
  .replace(/\r/g, "%0D")
  .replace(/\n/g, "%0A");
const safeSummaryText = (value: string) => String(value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/\|/g, "&#124;")
  .replace(/[\r\n]+/g, " ");
function reportFailureSummary(message: string): void {
  failureReported = true;
  console.error(`::error::${safeWorkflowCommand(message)}`);
  appendStepSummary(`\n### Repo health failed\n\n- ${safeSummaryText(message)}\n`);
}

function env(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value || fallback;
}

function token(): string {
  const value = process.env.GH_TOKEN?.trim() || process.env.GITHUB_TOKEN?.trim();
  if (!value) throw new Error("GH_TOKEN or GITHUB_TOKEN is not set.");
  return value;
}

function repo(): string {
  const value = process.env.GITHUB_REPOSITORY?.trim();
  if (!value) throw new Error("GITHUB_REPOSITORY is not set.");
  return value;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(API + repo() + path, {
    ...init,
    headers: {
      Authorization: "Bearer " + token(),
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(path + " returned HTTP " + response.status);
  return (await response.json()) as T;
}

type CheckRun = {
  name: string;
  status: string;
  conclusion: string | null;
  html_url?: string;
  app?: { slug?: string } | null;
  /** The workflow that produced this check, when it came from Actions. */
  workflow?: string | null;
};
type Pull = {
  number: number;
  title: string;
  created_at: string;
  head: { ref: string; sha: string };
  base: { ref: string };
  state: string;
  merged_at: string | null;
  closed_at: string | null;
  html_url: string;
};
type Branch = { name: string; protected: boolean };

export type ActionsRun = { id: number; name: string };

/**
 * GitHub GET /actions/runs returns an envelope:
 * { total_count, workflow_runs: [...] }. Treating it as a raw array caused
 * repo-health to fail with "actionsRuns.map is not a function".
 */
export function parseActionsRunsResponse(value: unknown): ActionsRun[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("GitHub Actions runs response must be an object containing workflow_runs.");
  }
  const rows = (value as { workflow_runs?: unknown }).workflow_runs;
  if (!Array.isArray(rows)) {
    throw new Error("GitHub Actions runs response is missing the workflow_runs array.");
  }
  return rows.map((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error("GitHub Actions runs response contains an invalid workflow_runs[" + index + "] entry.");
    }
    const id = (row as { id?: unknown }).id;
    const name = (row as { name?: unknown }).name;
    if (!Number.isSafeInteger(id) || (id as number) <= 0 || typeof name !== "string" || !name.trim()) {
      throw new Error("GitHub Actions runs response contains a workflow_runs[" + index + "] entry without a valid id and name.");
    }
    return { id: id as number, name: name.trim() };
  });
}

/** Fetch every Actions run associated with this exact SHA, not only the first API page. */
export async function actionsRunsForCommit(sha: string): Promise<ActionsRun[]> {
  const all: ActionsRun[] = [];
  const perPage = 100;
  for (let page = 1; page <= 20; page += 1) {
    const payload = await api<unknown>(
      "/actions/runs?head_sha=" + encodeURIComponent(sha) + "&per_page=" + perPage + "&page=" + page,
    );
    const rows = parseActionsRunsResponse(payload);
    all.push(...rows);
    if (rows.length < perPage) return all;
  }
  throw new Error("GitHub Actions runs response exceeded 2,000 entries for commit " + sha + "; refusing to report an incomplete workflow map.");
}

/**
 * The check whose absence is worse than any red in a monitor: main's own gate.
 *
 * On 2026-12-23 the tip c6354cf8 had no "ZIKR / Quality Gate" check run at all, because that run was
 * cancelled, and the report named two monitors instead and said nothing about the gate never having
 * run. A report that is loud about the weather and quiet about the fire is worse than no report.
 */
export const REQUIRED_TREE_GATE = "ZIKR / Quality Gate";

/**
 * Checks that measure something other than the tree, and why each one is excluded.
 *
 * Rule 3 is "main is green", and green is a statement about the tree: the build, the types, the tests,
 * the lint, the static export. A check that fails because a database is over quota is a true fact about
 * the database and a false one about the tree, and on 2026-12-23 three of them were counted as three
 * separate failures of main when they were one outage counted three ways.
 *
 * The exclusion is a table rather than a prefix match on purpose: it is meant to be read and argued
 * with. A check that is not named here counts as a tree failure, so adding an exclusion is a deliberate
 * act with a reason beside it, not a filter that quietly widens.
 */
export const NON_TREE_CHECK_REASONS: Readonly<Record<string, string>> = {
  "expand":
    "the held-article expander runs `pnpm content:expand` with the service-role key against the database; " +
    "a 402 or a quota response there is the database answering, not the tree",
  "Supabase Preview":
    "it creates and reads a preview database branch, so its failure is the database service, not the commit",
  "ZIKR / Live database (needs the database; reports, does not block)":
    "its own name says it needs the database and reports rather than blocks",
  "health":
    "the deployed-site health probe measures production, not the tree",
  "Production serves main's tip":
    "it compares the served commit with the tip, which is deploy state rather than the tree",
};

/** Whether a failing check is a statement about the tree or about something the tree depends on. */
export function isTreeCheck(name: string): boolean {
  return NON_TREE_CHECK_REASONS[name] === undefined;
}

export type MainCheckVerdict = {
  treeFailures: CheckRun[];
  environmentFailures: CheckRun[];
  gate: CheckRun | null;
  gateMissing: boolean;
  gateCancelled: boolean;
  gateFailed: boolean;
  pending: CheckRun[];
  red: boolean;
};

/**
 * Rule 3, decided from the tip's check runs.
 *
 * Red means one of three things, and each is reported by name:
 *   - a tree check failed (a build, a test, a type or lint check, the static export);
 *   - the gate never ran, which is worse than a red in a monitor because it means nothing measured the tree;
 *   - the gate was cancelled, which is the same absence with a reason attached.
 *
 * A monitor failure is reported beside them and does not make main red. It is still named, because a
 * database outage is worth seeing - it is just not a reason to say the tree is broken.
 */
export function classifyMainChecks(runs: readonly CheckRun[]): MainCheckVerdict {
  // The gate is judged on its own, below. Counting it here as well would report one absence twice and
  // would let a cancelled gate read as "a tree check failed" instead of "the tree was never judged".
  const failing = runs.filter(
    (run) => run.status === "completed" &&
      run.name !== REQUIRED_TREE_GATE &&
      !["success", "neutral", "skipped"].includes(run.conclusion ?? ""),
  );
  const treeFailures = failing.filter((run) => isTreeCheck(run.name));
  const environmentFailures = failing.filter((run) => !isTreeCheck(run.name));
  const gate = runs.find((run) => run.name === REQUIRED_TREE_GATE) ?? null;
  const gateMissing = gate === null;
  const gateCancelled = gate !== null && gate.conclusion === "cancelled";
  // A gate still running has not judged the tree yet; reddening on it would cry wolf on every merge.
  const gateFailed = gate !== null && gate.status === "completed" &&
    !["success", "neutral", "skipped"].includes(gate.conclusion ?? "");
  const pending = runs.filter((run) => run.status !== "completed");
  return {
    treeFailures,
    environmentFailures,
    gate,
    gateMissing,
    gateCancelled,
    gateFailed,
    pending,
    red: treeFailures.length > 0 || gateMissing || gateFailed,
  };
}

/** The workflow that produced a check, so a monitor failure cannot read as a code failure. */
export function checkProducer(run: CheckRun): string {
  if (run.workflow) return run.workflow;
  if (run.app?.slug) return run.app.slug;
  return "an unnamed producer";
}

/**
 * The reasons main is red, in the order a person should read them: the gate first, because its absence
 * is the one that means nothing measured the tree, then the tree checks that failed by name and producer.
 *
 * Pure and exported so the test can hold the property that matters: a monitor failure never appears in
 * this list, and a missing or cancelled gate always does.
 */
export function describeMainRedReasons(verdict: MainCheckVerdict): string[] {
  const reasons: string[] = [];
  if (verdict.gateMissing) {
    reasons.push("no " + REQUIRED_TREE_GATE + " check run exists on this commit, so nothing measured the tree");
  } else if (verdict.gateFailed) {
    reasons.push(REQUIRED_TREE_GATE + " concluded " + (verdict.gate?.conclusion ?? "without a conclusion") + ", so the tree was never judged");
  }
  for (const run of verdict.treeFailures) {
    reasons.push(checkProducer(run) + " / " + run.name + " failed");
  }
  return reasons;
}

/**
 * Rule 3: the check runs on main's tip, by name, with what they concluded and what produced them.
 *
 * The workflow name is resolved from the Actions run the check belongs to, because a bare job name
 * ("expand", "health", "publish") appears in a dozen workflows and naming the job without its workflow
 * is how a monitor failure came to read as a code failure.
 */
export async function mainHealth(): Promise<{ sha: string; runs: CheckRun[]; verdict: MainCheckVerdict }> {
  const tip = await api<{ sha: string }>("/commits/main");
  const runs = await api<{ check_runs: CheckRun[] }>("/commits/" + tip.sha + "/check-runs?per_page=100");
  const actionsRuns = await actionsRunsForCommit(tip.sha);
  const workflowByRunId = new Map(actionsRuns.map((run) => [String(run.id), run.name]));
  const enriched = (runs.check_runs ?? []).map((run) => {
    const match = run.html_url?.match(/\/actions\/runs\/(\d+)/);
    const workflow = match ? workflowByRunId.get(match[1]) ?? null : null;
    return { ...run, workflow };
  });
  return { sha: tip.sha, runs: enriched, verdict: classifyMainChecks(enriched) };
}

/**
 * Rule 1: pull requests older than the window, oldest first.
 * Pending checks are not age - a pull request waiting on its own gate is working as designed.
 */
export function stalePullRequests(pulls: Pull[], now: number, ageDays: number): Pull[] {
  const cutoff = now - ageDays * 24 * 60 * 60 * 1000;
  return pulls
    .filter((pull) => Date.parse(pull.created_at) < cutoff)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

/**
 * Rule 4: branches whose pull request is merged or closed and which still exist.
 * A branch with no pull request at all is not an orphan by this rule - it may be a
 * lane's working branch, and the rule is about finished work left lying around.
 */
export function orphanBranches(branches: Branch[], pulls: Pull[], now: number, graceDays: number): string[] {
  const finished = new Map<string, { merged: boolean; closedAt: number }>();
  for (const pull of pulls) {
    const doneAt = Date.parse(pull.merged_at ?? pull.closed_at ?? "");
    if (!Number.isFinite(doneAt)) continue;
    const previous = finished.get(pull.head.ref);
    // Keep the most recent finish per branch, so a reopened-and-closed branch reports once.
    if (!previous || previous.closedAt < doneAt) {
      finished.set(pull.head.ref, { merged: Boolean(pull.merged_at), closedAt: doneAt });
    }
  }
  const graceMs = graceDays * 24 * 60 * 60 * 1000;
  return branches
    .filter((branch) => !branch.protected)
    .map((branch) => branch.name)
    .filter((name) => {
      const done = finished.get(name);
      return Boolean(done) && now - (done as { closedAt: number }).closedAt > graceMs;
    })
    .sort();
}

function bulletList(items: string[], limit = 25): string {
  const shown = items.slice(0, limit).map((item) => "- " + item);
  if (items.length > limit) shown.push("- ... and " + (items.length - limit) + " more");
  return shown.join("\n");
}

async function main(): Promise<void> {
  const now = Date.now();
  const ageDays = Number(env("REPO_HEALTH_PR_AGE_DAYS", "3"));
  const graceDays = Number(env("REPO_HEALTH_BRANCH_GRACE_DAYS", "7"));

  const health = await mainHealth();
  const pulls = await api<Pull[]>("/pulls?state=all&per_page=100&sort=created&direction=desc");
  const branches = await api<Branch[]>("/branches?per_page=100");
  const openPulls = pulls.filter((pull) => pull.state === "open");
  const stale = stalePullRequests(openPulls, now, ageDays);
  const orphans = orphanBranches(branches, pulls, now, graceDays);

  console.log(JSON.stringify({
    main: {
      sha: health.sha,
      red: health.verdict.red,
      gate: health.verdict.gate ? health.verdict.gate.conclusion : "missing",
      treeFailures: health.verdict.treeFailures.map((run) => checkProducer(run) + " / " + run.name),
      environmentFailures: health.verdict.environmentFailures.map((run) => checkProducer(run) + " / " + run.name),
      pending: health.verdict.pending.length,
    },
    openPulls: openPulls.length,
    stalePulls: stale.map((pull) => "#" + pull.number + " (" + Math.floor((now - Date.parse(pull.created_at)) / 86_400_000) + "d)"),
    orphanBranches: orphans,
  }, null, 2));

  if (!githubIssueChannelAvailable()) {
    console.log("issue channel not configured; reporting to the log only");
  }

  // Rule 3. The red run is the alarm; the issue is where a person reads what failed, and it says which
  // half of the truth each failure is: the tree, or something the tree depends on.
  if (health.verdict.red) {
    const reasons = describeMainRedReasons(health.verdict);
    const summaryLine =
      `main ${health.sha.slice(0, 8)} is red: ${reasons.join("; ")}. ` +
      "A red main blocks every merge until the named tree check is fixed; the producer of each check is named so a monitor failure is not read as a code failure.";
    reportFailureSummary(summaryLine);
    const treeDetail = health.verdict.treeFailures.length > 0
      ? health.verdict.treeFailures
        .map((run) => "- **" + run.name + "** from `" + checkProducer(run) + "`" + (run.html_url ? " - " + run.html_url : ""))
        .join("\n")
      : "- none: every tree check that ran passed";
    const environmentDetail = health.verdict.environmentFailures.length > 0
      ? "\n\n### Not counted as tree failures\n\nThese failed, and they measure something the tree depends on rather than the tree. They are named so the outage is visible, and excluded so it is not counted three times as three broken commits.\n\n" +
        health.verdict.environmentFailures
          .map((run) => "- **" + run.name + "** from `" + checkProducer(run) + "` - " +
            (NON_TREE_CHECK_REASONS[run.name] ?? "not a tree check") + (run.html_url ? " - " + run.html_url : ""))
          .join("\n")
      : "";
    await openOrUpdateIssue({
      titlePrefix: MAIN_RED_PREFIX,
      title: MAIN_RED_PREFIX + " " + health.sha.slice(0, 8) + " is red on " + reasons.length + " reason(s)",
      body:
        "`main` at " + health.sha.slice(0, 8) + " is red. Rule 3: a red main blocks every merge until it is fixed.\n\n" +
        "### The tree\n\n" + treeDetail + environmentDetail,
    });
    throw new Error("main is red; see the repo-health step summary for the named tree check");
  }
  // A monitor failure on a green tree is reported and does not fail this run: it is a fact about the
  // database or the deployment, and the guards that own those facts alarm on their own schedules.
  if (health.verdict.environmentFailures.length > 0) {
    console.log(
      "repo health: the tree is green; " + health.verdict.environmentFailures.length +
      " non-tree check(s) failed (" +
      health.verdict.environmentFailures.map((run) => checkProducer(run) + " / " + run.name).join(", ") +
      "). Named, not counted as a tree failure.",
    );
  }

  // Rules 1 and 4 are reports. They never fail the run: the habit is the fix, and a
  // red run for a report is how a real alarm gets ignored.
  if (stale.length > 0) {
    await openOrUpdateIssue({
      titlePrefix: STALE_PR_PREFIX,
      title: STALE_PR_PREFIX + " " + stale.length + " pull request(s) older than " + ageDays + " days",
      body:
        "Rule 1: merge as you go. These are open and older than " + ageDays + " days.\n\n" +
        bulletList(stale.map((pull) => "#" + pull.number + " " + pull.title + " - " +
          Math.floor((now - Date.parse(pull.created_at)) / 86_400_000) + "d - " + pull.html_url)),
    });
  }
  if (orphans.length > 0) {
    await openOrUpdateIssue({
      titlePrefix: ORPHAN_BRANCH_PREFIX,
      title: ORPHAN_BRANCH_PREFIX + " " + orphans.length + " branch(es) with a finished pull request",
      body:
        "Rule 4: a branch is deleted when its pull request is merged or closed. These have been " +
        "finished for more than " + graceDays + " days and still exist.\n\n" + bulletList(orphans),
    });
  }
  console.log("repo health: main green, " + stale.length + " stale pull request(s), " + orphans.length + " orphan branch(es)");
}

// Run the report only when this file is the entry point. Importing it - which the tests do - must not
// fire a report against whatever repository the importing process happens to have configured.
const invokedDirectly = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    if (!failureReported) {
      reportFailureSummary(`repo-health could not complete: ${message}. Check the reported API or configuration failure and rerun after it is corrected.`);
    }
    process.exitCode = 1;
  });
}
