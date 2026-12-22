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

type CheckRun = { name: string; status: string; conclusion: string | null; html_url?: string };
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

/** Rule 3: the check runs on main's tip, by name, with what they concluded. */
export async function mainHealth(): Promise<{ sha: string; failing: CheckRun[]; pending: CheckRun[] }> {
  const tip = await api<{ sha: string }>("/commits/main");
  const runs = await api<{ check_runs: CheckRun[] }>("/commits/" + tip.sha + "/check-runs?per_page=100");
  const failing = runs.check_runs.filter(
    (run) => run.status === "completed" && !["success", "neutral", "skipped"].includes(run.conclusion ?? ""),
  );
  const pending = runs.check_runs.filter((run) => run.status !== "completed");
  return { sha: tip.sha, failing, pending };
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
    main: { sha: health.sha, failing: health.failing.map((run) => run.name), pending: health.pending.length },
    openPulls: openPulls.length,
    stalePulls: stale.map((pull) => "#" + pull.number + " (" + Math.floor((now - Date.parse(pull.created_at)) / 86_400_000) + "d)"),
    orphanBranches: orphans,
  }, null, 2));

  if (!githubIssueChannelAvailable()) {
    console.log("issue channel not configured; reporting to the log only");
  }

  // Rule 3. The red run is the alarm; the issue is where a person reads what failed.
  if (health.failing.length > 0) {
    const names = health.failing.map((run) => run.name);
    const summaryLine = `main ${health.sha.slice(0, 8)} is red: ${health.failing.length} completed check(s) failed (${names.join(", ")}). Fix the named check failures on main before merging; inspect each check's run output for its specific cause.`;
    reportFailureSummary(summaryLine);
    const detail = health.failing
      .map((run) => "- " + run.name + (run.html_url ? " - " + run.html_url : ""))
      .join("\n");
    await openOrUpdateIssue({
      titlePrefix: MAIN_RED_PREFIX,
      title: MAIN_RED_PREFIX + " " + health.sha.slice(0, 8) + " has " + health.failing.length + " failing check(s)",
      body: "`main` at " + health.sha.slice(0, 8) + " is red. Rule 3: a red main blocks every merge until it is fixed.\n\n" + detail,
    });
    throw new Error("main is red; see the repo-health step summary for failing check names");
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

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  if (!failureReported) {
    reportFailureSummary(`repo-health could not complete: ${message}. Check the reported API or configuration failure and rerun after it is corrected.`);
  }
  process.exitCode = 1;
});
