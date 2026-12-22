#!/usr/bin/env node
/**
 * Scheduler watchdog.
 *
 * GitHub silently drops `schedule` events while CI is busy (2026-12-02: the
 * social publisher had no tick between 16:34 and 18:16 UTC, and the ten-minute
 * Android release poll went quiet for 56 minutes). Every workflow below is
 * dispatchable, so when its newest run is older than its expected gap the
 * watchdog dispatches it directly instead of waiting for a tick that may never
 * arrive.
 *
 * The watchdog never changes what a workflow does: it only starts a run the
 * schedule already owed.
 */

const repository = process.env.GITHUB_REPOSITORY?.trim();
const token = process.env.GITHUB_TOKEN?.trim();
const ref = process.env.WATCHDOG_REF?.trim() || "main";

/** Expected maximum minutes between runs, with headroom over each cron. */
export const WATCHDOG_TARGETS = Object.freeze([
  // The publisher runs every five minutes and a due slot may not wait. Eight minutes was the
  // window when this watchdog also ran every five, and the pair cost 1,212 minutes in three
  // days: the watchdog dispatched the publisher on nearly every tick, because a five-minute
  // cron in this repository is dropped more often than it fires. Twenty minutes matches the
  // watchdog's own fifteen-minute cadence, so a dropped tick is still picked up inside one
  // tick of the watchdog instead of turning the watchdog into the publisher's scheduler.
  { workflow: "publish-social.yml", name: "Social publisher", maxGapMinutes: 20,
    // The job condition requires inputs.operation == publish_queue, so a dispatch without it
    // is accepted by the API and then skipped by the job: the quietest way to stop a publisher.
    inputs: { operation: "publish_queue" } },
  { workflow: "auto-publish-android-release.yml", name: "Android release poll", maxGapMinutes: 35 },
  { workflow: "generate-ai-video.yml", name: "AI video worker", maxGapMinutes: 7 * 60 },
  { workflow: "generate-written-content.yml", name: "Site content generator", maxGapMinutes: 7 * 60 },
  { workflow: "publish-site-content.yml", name: "Site content publisher", maxGapMinutes: 40 },
  // The stall guard used to own an hourly cron. It is now started from here like every other
  // recurring job, so its window is the gap that keeps an hour-long check an hour-long check.
  { workflow: "publish-stall-guard.yml", name: "Publish stall guard", maxGapMinutes: 65 },
  { workflow: "expand-held-articles.yml", name: "Held article expander", maxGapMinutes: 26 * 60 },
  { workflow: "english-content-sync.yml", name: "English content sync", maxGapMinutes: 26 * 60 },
  // Offline content refresh is manual while production migration lineage is reconciled.
  { workflow: "storage-retention.yml", name: "Storage retention", maxGapMinutes: 26 * 60 },
  { workflow: "sync-social-insights.yml", name: "Social insights sync", maxGapMinutes: 26 * 60 },
  // EIGHT DAYS, BECAUSE THE MONITOR IS WEEKLY NOW, 2026-12-22. This number is not a stale-check of
  // the probe - it is the window this dispatcher uses to decide the probe has not run and to fire
  // it itself. At 26 hours it would re-dispatch a weekly probe every day, and the weekly schedule
  // would be undone within a day of merging it. The monitor's own threshold and this one are one
  // decision in two files: change the schedule and both move, or the dispatcher silently restores
  // the cadence the schedule was changed to leave behind.
  { workflow: "supabase-production-health.yml", name: "Supabase production health", maxGapMinutes: 8 * 24 * 60 },
  // Daily since 2026-12-17. A weekly sweep reported a migration as missing for a week after
  // production had applied it, so the answer it gave was about the day it ran, not about now.
  { workflow: "migration-coverage-full-sweep.yml", name: "Migration coverage sweep", maxGapMinutes: 26 * 60 },
  { workflow: "audit-video-media.yml", name: "Published video media audit", maxGapMinutes: 26 * 60, inputs: { confirmation: "RUN_MEDIA_AUDIT" } },
  { workflow: "served-commit-check.yml", name: "Production served-commit check", maxGapMinutes: 65 },
]);

export function isStale(lastRunAt, maxGapMinutes, now = Date.now()) {
  if (!lastRunAt) return true;
  const startedAt = Date.parse(lastRunAt);
  if (Number.isNaN(startedAt)) return true;
  return now - startedAt > maxGapMinutes * 60_000;
}

const REPORTABLE_CONCLUSIONS = new Set([
  "failure",
  "cancelled",
  "timed_out",
  "action_required",
  "stale",
  "startup_failure",
]);

/** One entry per failed scheduled run attempt, grouped by its GitHub conclusion. */
export function scheduledFailuresByConclusion(targets, runsByWorkflow, since) {
  const uniqueRuns = new Map();
  const sinceMs = Date.parse(since);
  for (const target of targets) {
    const runs = [...new Map(
      (runsByWorkflow[target.workflow] ?? [])
        .filter((run) => run.event === "schedule" && run.status === "completed")
        .map((run) => [`${run.id}:${run.run_attempt ?? 1}`, run]),
    ).values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const inWindowFailures = runs.filter((run) => {
      const createdMs = Date.parse(run.created_at ?? "");
      return REPORTABLE_CONCLUSIONS.has(run.conclusion) && Number.isFinite(createdMs) && createdMs >= sinceMs;
    });
    if (inWindowFailures.length === 0) continue;
    const newestFailure = inWindowFailures[0];
    const newestIndex = runs.findIndex((run) =>
      String(run.id) === String(newestFailure.id) && (run.run_attempt ?? 1) === (newestFailure.run_attempt ?? 1),
    );
    let streakCount = 0;
    let streakStartedAt = null;
    for (const run of runs.slice(newestIndex)) {
      if (!REPORTABLE_CONCLUSIONS.has(run.conclusion)) break;
      streakCount += 1;
      streakStartedAt = run.created_at;
    }
    for (const run of inWindowFailures) {
      const key = `${target.workflow}:${run.id}:${run.run_attempt ?? 1}`;
      if (!uniqueRuns.has(key)) {
        uniqueRuns.set(key, { ...run, workflow: target.workflow, streakCount, streakStartedAt });
      }
    }
  }
  const grouped = new Map();
  for (const run of uniqueRuns.values()) {
    const group = grouped.get(run.conclusion) ?? [];
    group.push(run);
    grouped.set(run.conclusion, group);
  }
  return [...grouped.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([conclusion, runs]) => ({
      conclusion,
      runs: runs.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    }));
}

async function api(path, init = {}) {
  const response = await fetch("https://api.github.com" + path, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok && response.status !== 204) {
    throw new Error("GitHub API " + path + " returned HTTP " + response.status + ": " + (await response.text()).slice(0, 200));
  }
  return response.status === 204 ? null : response.json();
}

async function main() {
  if (!repository || !token) throw new Error("GITHUB_REPOSITORY and GITHUB_TOKEN are required.");
  const now = Date.now();
  const stale = [];
  for (const target of WATCHDOG_TARGETS) {
    const runs = await api(
      "/repos/" + repository + "/actions/workflows/" + target.workflow + "/runs?per_page=1&exclude_pull_requests=true",
    );
    const latest = Array.isArray(runs?.workflow_runs) ? runs.workflow_runs[0] : null;
    const lastRunAt = latest?.created_at ?? null;
    if (isStale(lastRunAt, target.maxGapMinutes, now)) {
      stale.push({ ...target, lastRunAt });
    } else {
      console.log(`ok    ${target.name}: last run ${lastRunAt}`);
    }
  }

  const failureWindowStart = new Date(now - 24 * 60 * 60_000).toISOString();
  const failureRunLists = await Promise.all(WATCHDOG_TARGETS.map(async (target) => {
    const history = [];
    for (let page = 1; ; page += 1) {
      const result = await api(
        "/repos/" + repository + "/actions/workflows/" + target.workflow +
          "/runs?per_page=100&exclude_pull_requests=true&event=schedule&page=" + page,
      );
      const pageRuns = Array.isArray(result?.workflow_runs) ? result.workflow_runs : [];
      history.push(...pageRuns);
      const successBeforeWindow = pageRuns.some((run) =>
        run.status === "completed" && run.conclusion === "success" && Date.parse(run.created_at ?? "") < Date.parse(failureWindowStart),
      );
      if (pageRuns.length < 100 || successBeforeWindow) break;
    }
    return [target.workflow, history];
  }));
  const failuresByConclusion = scheduledFailuresByConclusion(
    WATCHDOG_TARGETS,
    Object.fromEntries(failureRunLists),
    failureWindowStart,
  );
  if (failuresByConclusion.length > 0) {
    const report = ["## Scheduled workflow failures in the last 24 hours"];
    for (const group of failuresByConclusion) {
      report.push(`### ${group.conclusion} (${group.runs.length})`);
      for (const run of group.runs) {
        report.push(`- ${run.workflow} run ${run.id}, attempt ${run.run_attempt ?? 1}, ${run.created_at}; ${run.streakCount} consecutive failing run(s) since ${run.streakStartedAt}${run.html_url ? `: ${run.html_url}` : ""}`);
      }
    }
    const text = report.join("\n");
    console.error(text);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const { appendFileSync } = await import("node:fs");
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${text}\n`);
    }
  }

  if (stale.length === 0) {
    console.log("Scheduler watchdog: every target ran inside its window.");
    return;
  }

  let failures = 0;
  for (const target of stale) {
    try {
      await api("/repos/" + repository + "/actions/workflows/" + target.workflow + "/dispatches", {
        method: "POST",
        // A workflow whose manual dispatch demands a confirmation input rejects a dispatch without
        // it (audit-video-media answered HTTP 422 and the whole watchdog run went red). The input
        // only guards a human hand-dispatch; the scheduled run of the same workflow never carries
        // it, so the watchdog supplying it starts the run the schedule already owed.
        body: JSON.stringify({ ref, ...(target.inputs ? { inputs: target.inputs } : {}) }),
      });
      console.log(
        `stale ${target.name}: last run ${target.lastRunAt ?? "never"} (window ${target.maxGapMinutes}m); dispatched on ${ref}`,
      );
    } catch (error) {
      failures += 1;
      console.error(`stale ${target.name}: dispatch failed: ${error.message}`);
    }
  }
  if (failures > 0) throw new Error(failures + " watchdog dispatch(es) failed.");
}

if (process.argv[1]?.endsWith("check-workflow-heartbeats.mjs")) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
