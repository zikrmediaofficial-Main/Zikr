#!/usr/bin/env node
/**
 * Dispatch a deploy only when nothing is queued or running, and say what it is waiting on.
 *
 * The deploy workflow sets `concurrency: cancel-in-progress: false`, which protects the run that
 * is executing. It does not protect a run that is only PENDING: GitHub allows one running and one
 * pending run per concurrency group, so a third dispatch evicts the older pending one and marks it
 * cancelled. That eviction is silent, it happens outside the workflow, and it looks exactly like a
 * deliberate cancellation in the run list.
 *
 * Measured on 2026-12-19: 50438672558 was created 03:37:38Z while 50438239996 was running, sat
 * pending with zero jobs, and was cancelled at 04:01:11Z - two seconds after 50440836440 was
 * dispatched, while 50438239996 kept running until 04:01:14Z. Nothing in the repository calls the
 * cancel endpoint; the queue did it.
 *
 * So the only way to guarantee a deploy is not dropped is to not create a second one. Every lane
 * that dispatches should call this instead of POSTing to the dispatches endpoint directly.
 *
 *   node scripts/ci/dispatch-deploy-when-queue-is-empty.mjs [--dry-run] [--workflow NAME]
 *
 * Exit codes, because a caller has to tell "busy" from "broken":
 *   0  dispatched (or, with --dry-run, the queue is empty and a dispatch would happen)
 *   2  refused: a run is queued or running, and it is named in the output
 *   1  the queue could not be read, or the dispatch failed
 */
const REPO = process.env.GITHUB_REPOSITORY || "zikrmediaofficial-Main/Zikr";
const argv = process.argv;
const valueOf = (flag, fallback) => {
  const index = argv.indexOf(flag);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
};
const WORKFLOW = valueOf("--workflow", "deploy-cloudflare.yml");
const DRY_RUN = argv.includes("--dry-run");
const TOKEN = process.env.GH_DISPATCH_TOKEN || process.env.GITHUB_TOKEN || "";
const REF = valueOf("--ref", "main");

// Every state in which a run holds or waits for the group. "completed" is the only one that does
// not, and a run in any of these can be the one a new dispatch evicts.
const BUSY = new Set([
  "queued",
  "in_progress",
  "requested",
  "waiting",
  "pending",
]);

const api = (path, init = {}) =>
  fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${TOKEN}`,
      "x-github-api-version": "2022-11-28",
      ...(init.headers ?? {}),
    },
  });

if (!TOKEN) {
  console.error(
    "[dispatch-guard] no GH_DISPATCH_TOKEN or GITHUB_TOKEN, so the queue cannot be read; refusing to dispatch blind"
  );
  process.exit(1);
}

const runsResponse = await api(
  `/actions/workflows/${WORKFLOW}/runs?per_page=20`
);
if (!runsResponse.ok) {
  console.error(
    `[dispatch-guard] could not read the run list: ${runsResponse.status} ${runsResponse.statusText}`
  );
  process.exit(1);
}
const runs = (await runsResponse.json()).workflow_runs ?? [];
const busy = runs.find(run => BUSY.has(run.status));

if (busy) {
  console.log(
    `queued behind run ${busy.id} (${busy.status}${busy.conclusion ? `/${busy.conclusion}` : ""}, ` +
      `${busy.head_sha.slice(0, 8)}, created ${busy.created_at}). Not dispatching: a second dispatch ` +
      `evicts a pending run rather than queueing behind it, and the eviction is silent.`
  );
  process.exit(2);
}

if (DRY_RUN) {
  console.log(
    `the queue is empty: no ${WORKFLOW} run is queued or running, so a dispatch on ${REF} would go ahead`
  );
  process.exit(0);
}

const dispatch = await api(`/actions/workflows/${WORKFLOW}/dispatches`, {
  method: "POST",
  body: JSON.stringify({ ref: REF }),
});
if (dispatch.status !== 204) {
  console.error(
    `[dispatch-guard] dispatch failed: ${dispatch.status} ${await dispatch.text()}`
  );
  process.exit(1);
}
// The dispatches endpoint returns no id, so the run is read back: a dispatch nobody can name is
// the same shape as a deploy nobody can find.
await new Promise(resolve => setTimeout(resolve, 5000));
const after = await api(`/actions/workflows/${WORKFLOW}/runs?per_page=5`);
const created = after.ok
  ? ((await after.json()).workflow_runs ?? []).find(
      run => run.head_branch === REF
    )
  : null;
console.log(
  created
    ? `dispatched ${WORKFLOW} on ${REF}: run ${created.id} (${created.head_sha.slice(0, 8)})`
    : `dispatched ${WORKFLOW} on ${REF}`
);
