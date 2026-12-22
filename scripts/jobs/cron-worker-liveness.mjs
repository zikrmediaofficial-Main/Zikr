/**
 * Is the thing that schedules everything still scheduling?
 *
 * Seven workflows are started by the Cloudflare Worker `zikr-cron-trigger`
 * (workers/cron-trigger, cron every five minutes): both publishers, the stall guard, the
 * publish-slot scheduler, the site health check, the scheduler watchdog, and the video worker's
 * four slots. GitHub's own crons for those workflows are a fallback that mostly does not arrive -
 * on 22 December the video worker's cron delivered one of its four slots in 24 hours.
 *
 * That makes one Worker the scheduler for publishing and for the site check, and its failure is
 * invisible: every symptom reads as "GitHub's scheduler is flaky again", which is exactly what the
 * Worker exists to stop people saying. A dead man's switch that reports its own death as a
 * different man's illness.
 *
 * So this asks the one question the thing being watched cannot answer for itself: did any workflow
 * that ONLY the Worker can start actually start? publish-site-content.yml and publish-social.yml
 * have no cron of their own - workflow_dispatch is their only trigger - so a run of either is proof
 * the Worker dispatched, and the absence of both inside the window is proof it did not.
 *
 * It runs from a workflow with its own independent schedule and names the Worker, its cron and the
 * last dispatch it can see. It never asks one of the seven whether it ran: a check inside the thing
 * it watches is the defect this repository keeps rediscovering.
 *
 * No dependencies on purpose. A liveness check that needs a lockfile install is a liveness check
 * that fails for a reason unrelated to the thing it watches.
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The Worker's identity, so the failure text can say what should be firing. */
export const CRON_WORKER_NAME = "zikr-cron-trigger";
export const CRON_WORKER_SCHEDULE = "*/5 * * * *";

/**
 * The marker the Worker stamps on every dispatch it makes.
 *
 * A run of one of the seven is NOT evidence about the Worker on its own. publish-social also fires
 * on `workflow_run`, a person or a recovery script can dispatch any of them, and the runs list
 * labels every one of those `workflow_dispatch` too. The Worker therefore passes
 * `dispatch_origin: cron-worker` to all seven, and each workflow writes it into `run-name`, which
 * the runs API returns as `name`. So the marker is the evidence, and everything else is
 * coincidence wearing the same shape.
 */
export const WORKER_DISPATCH_MARKER = "cron-worker";

/** Every workflow the Worker starts, for the failure text rather than the verdict. */
export const WORKER_STARTED_WORKFLOWS = [
  "publish-site-content.yml",
  "publish-social.yml",
  "publish-stall-guard.yml",
  "video-publish-scheduler.yml",
  "site-health.yml",
  "scheduler-watchdog.yml",
  "generate-ai-video.yml",
];

/**
 * The verdict, from runs already fetched.
 *
 * A dispatch counts when its workflow has no cron of its own and it was created inside the window.
 * Deliberately not "a run happened": a GitHub cron firing for generate-ai-video says nothing about
 * the Worker, and reading it as evidence is how a dead Worker stays invisible.
 */
export function evaluateCronWorkerLiveness({ runs, now, windowMinutes }) {
  const windowMs = Math.max(1, windowMinutes) * 60 * 1000;
  const dispatches = runs
    .filter((run) => typeof run.name === "string" && run.name.startsWith(WORKER_DISPATCH_MARKER))
    .map((run) => ({ ...run, at: Date.parse(run.createdAt) }))
    .filter((run) => Number.isFinite(run.at))
    .sort((a, b) => b.at - a.at);

  const newest = WORKER_STARTED_WORKFLOWS.map((workflow) => {
    const forWorkflow = runs
      .filter((run) => run.workflow === workflow)
      .map((run) => ({ ...run, at: Date.parse(run.createdAt) }))
      .filter((run) => Number.isFinite(run.at))
      .sort((a, b) => b.at - a.at);
    return {
      workflow,
      createdAt: forWorkflow[0] ? forWorkflow[0].createdAt : null,
      event: forWorkflow[0] ? forWorkflow[0].name : null,
    };
  });

  const last = dispatches[0];
  const alive = Boolean(last) && now - last.at <= windowMs;
  return {
    alive,
    lastDispatchAt: last ? new Date(last.at).toISOString() : null,
    minutesSinceLastDispatch: last ? Math.round((now - last.at) / 60000) : null,
    windowMinutes,
    newest,
  };
}

/** The failure line. Named things, not "scheduler unhealthy". */
export function livenessFailureMessage(verdict) {
  const last = verdict.lastDispatchAt
    ? `Last dispatch: ${verdict.lastDispatchAt} (${verdict.minutesSinceLastDispatch} minutes ago).`
    : "No dispatch was found in the runs read at all.";
  const newest = verdict.newest
    .map((entry) => `${entry.workflow} ${entry.createdAt ?? "never"} (${entry.event ?? "no runs"})`)
    .join(", ");
  return (
    `The cron Worker ${CRON_WORKER_NAME} (cron ${CRON_WORKER_SCHEDULE}) has not dispatched in ` +
    `${verdict.windowMinutes} minutes. ${last} It is the only thing that starts ` +
    `${WORKER_STARTED_WORKFLOWS.join(", ")}; GitHub's own crons for them are a fallback that mostly does not arrive. ` +
    `Newest run of each workflow it starts: ${newest}. No run in the window carried ` +
    `${WORKER_DISPATCH_MARKER} in its run-name, which is the only thing that distinguishes this ` +
    `Worker's dispatch from a person's, a script's or a workflow_run's.`
  );
}

async function fetchRuns(repo, token, workflow) {
  const response = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(workflow)}/runs?per_page=10`,
    {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
      },
    },
  );
  if (!response.ok) {
    throw new Error(`${workflow}: GitHub answered ${response.status} ${response.statusText}`);
  }
  const body = await response.json();
  return (body.workflow_runs ?? []).map((run) => ({
    workflow,
    id: run.id,
    event: run.event,
    // run-name, which is where each workflow writes dispatch_origin. The runs API returns it as
    // `name`; the event alone cannot tell the Worker from anything else.
    name: typeof run.name === "string" ? run.name : "",
    createdAt: run.created_at,
  }));
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY ?? "zikrmediaofficial-Main/Zikr";
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? "";
  if (!token) {
    console.log("::error::cron-worker-liveness needs GITHUB_TOKEN to read the run lists");
    process.exit(1);
  }
  const windowMinutes = Number(process.env.LIVENESS_WINDOW_MINUTES ?? 45);
  const runs = [];
  for (const workflow of WORKER_STARTED_WORKFLOWS) {
    runs.push(...(await fetchRuns(repo, token, workflow)));
  }
  const verdict = evaluateCronWorkerLiveness({ runs, now: Date.now(), windowMinutes });
  const summary = [
    `cron worker liveness: ${verdict.alive ? "alive" : "NOT DISPATCHING"}`,
    `last dispatch: ${verdict.lastDispatchAt ?? "none"} (${verdict.minutesSinceLastDispatch ?? "n/a"} minutes ago)`,
    ...verdict.newest.map((entry) => `${entry.workflow}: ${entry.createdAt ?? "never"} "${entry.event ?? ""}"`.trim()),
  ].join("\n");
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  if (!verdict.alive) {
    console.log(`::error::${livenessFailureMessage(verdict)}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
