#!/usr/bin/env node
/**
 * Rebuild the site after the content publisher actually publishes something.
 *
 * The site is served from prerendered assets, and nothing in the content pipeline
 * deploys: publish-site-content writes rows and stops. Without this step a page
 * published at 03:00 stays frozen at whatever the last build saw.
 *
 * Three guards, because a rebuild loop is how this goes wrong:
 *   1. Never stack deploys. If a deploy is queued or running, skip.
 *   2. Never retry a failed deploy from here.
 *   3. Never alarm on every tick. A failed deploy is reported once, and again only
 *      when a new publish is waiting on it. An alarm that fires every fifteen
 *      minutes is noise people learn to ignore.
 */

import "../ci-fetch-header.mjs"; // the site answers a scripted client with 403 without it
import { appendFileSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * How long a dispatched workflow may take to appear in the runs list.
 *
 * Ten reads two seconds apart is twenty seconds, which is far longer than GitHub needs to register
 * a dispatch and short enough that a publisher run is not held up when the dispatch genuinely
 * failed. The window exists so that "no new run appeared" is a finding rather than a race.
 */
const DISPATCH_VISIBILITY_ATTEMPTS = Number(process.env.DISPATCH_VISIBILITY_ATTEMPTS ?? 10);
const DISPATCH_VISIBILITY_DELAY_MS = Number(process.env.DISPATCH_VISIBILITY_DELAY_MS ?? 2000);

export const ACTIVE_STATUSES = ["queued", "in_progress", "requested", "waiting", "pending"];

/**
 * The publisher prints one line: [publish-site-content] {"batchSize":20,"claimed":0,"published":0}
 * Returns the last published count it reported, or 0 when there is none.
 */
export function publishedCountFromLog(text) {
  if (typeof text !== "string") return 0;
  const lines = text.split(/\r?\n/);
  let published = 0;
  for (const line of lines) {
    const at = line.indexOf("[publish-site-content]");
    if (at === -1) continue;
    const json = line.slice(at + "[publish-site-content]".length).trim();
    try {
      const parsed = JSON.parse(json);
      if (typeof parsed.published === "number" && Number.isFinite(parsed.published)) {
        published = parsed.published;
      }
    } catch {
      // A malformed line is not a publish count; keep looking.
    }
  }
  return published;
}

function finishedAt(run) {
  return new Date(run.updated_at ?? run.created_at ?? 0).getTime();
}

/**
 * Decide what this publisher run should do about the deploy.
 * `deploys` is the deploy workflow's run list, newest first, as GitHub returns it.
 * `previousRun` is the publisher's own previous run, so a failure that was already
 * reported is not reported again.
 */
/**
 * Is production serving the commit main is at?
 *
 * This is the question the publisher actually means. It used to ask "was the last deploy run
 * green", which is a different question and only one of them is about the site: on 2026-12-19
 * run 769 was red because a contrast sweep was killed by its own timeout after 21 clean pages,
 * the deploy itself had landed and was verified by hand, and the publisher refused every tick
 * because of the colour. Content stopped for a run's colour twice that night, and the site was
 * correct both times.
 */
export function servesMainTip({ servedSha = null, mainTip = null } = {}) {
  if (!servedSha || !mainTip) return false;
  const served = String(servedSha);
  const tip = String(mainTip);
  return served.startsWith(tip.slice(0, 12)) || tip.startsWith(served.slice(0, 12));
}

export function decideDeploy({ published, deploys = [], previousRun = null, currentSha = null, publishedAt = null, servedSha = null, mainTip = null }) {
  const active = deploys.find(run => ACTIVE_STATUSES.includes(run.status));
  if (active) {
    // The test is TIME, not commit and not status. A deploy carries a publish only if it started after
    // the publish was written: a build that began before the row existed read a database without it and
    // will ship a prerender that does not contain it, whatever commit it is building.
    //
    // Both wrong answers cost something real on 2026-12-18. "A deploy is running, do not stack" skipped
    // a publish behind a deploy of an older commit, and the film stayed off /videos for hours. "Same
    // commit, so it is covered" would have skipped a deploy that started before the row was written and
    // shipped a build without it - the failure the 2026-12-17 note described.
    const startedAt = active.created_at ? new Date(active.created_at) : null;
    const publishedTime = publishedAt ? new Date(publishedAt) : null;
    const covers = Boolean(
      startedAt && publishedTime &&
      Number.isFinite(startedAt.getTime()) && Number.isFinite(publishedTime.getTime()) &&
      startedAt.getTime() > publishedTime.getTime(),
    );
    if (published > 0 && !covers) {
      return {
        action: "dispatch",
        reason: `deploy run ${active.id} (${active.status}${active.head_sha ? ", " + String(active.head_sha).slice(0, 8) : ""}) was created at ${active.created_at ?? "an unknown time"}, which is not after the publish at ${publishedTime ? publishedTime.toISOString() : "an unknown time"}; it cannot carry this publish, so a rebuild is dispatched behind it`,
        run: active,
        behindInflight: true,
      };
    }
    return {
      action: "skip",
      reason: covers
        ? `deploy run ${active.id} was created at ${startedAt.toISOString()}, after the publish at ${publishedTime.toISOString()}, so it reads the database with this publish in it`
        : `a deploy is already ${active.status} (run ${active.id}); not queueing another`,
      run: active,
      covered: covers,
      trustedRun: covers ? active : null,
    };
  }

  const differentFromMain = Boolean(servedSha && mainTip && !servesMainTip({ servedSha, mainTip }));
  if (differentFromMain) {
    const previousReported = Boolean(
      previousRun &&
      previousRun.status === "completed" &&
      previousRun.conclusion === "failure" &&
      (!currentSha || !previousRun.head_sha || previousRun.head_sha === currentSha),
    );
    if (!previousReported) {
      return {
        action: "alarm",
        reason: `production serves ${String(servedSha).slice(0, 12)} but main is at ${String(mainTip).slice(0, 12)}; the live site is behind main`,
        run: null,
        mainBehind: true,
        alreadyReported: false,
      };
    }
    return {
      action: "skip",
      reason: `production still serves ${String(servedSha).slice(0, 12)} while main is at ${String(mainTip).slice(0, 12)}; this difference was already reported by publisher run ${previousRun.id}`,
      run: null,
      mainBehind: true,
      alreadyReported: true,
    };
  }

  // A cancelled or skipped run is not an outcome. The deploy workflow now collapses its queue by
  // cancelling runs whose head is no longer main's tip (the freshness job), so the newest completed
  // run is routinely "cancelled" while the deploy that actually shipped finished green. Reading
  // that as a failed deploy alarmed the publisher and refused every later rebuild on a healthy main
  // — on 13 December it failed the architecture gate on branches whose only sin was being pushed
  // after a burst of merges. Only success and failure are outcomes here.
  const finished = deploys.filter(
    run => run.status === "completed" && (run.conclusion === "success" || run.conclusion === "failure"),
  );
  const last = finished[0];
  if (last && last.conclusion !== "success") {
    // A failed run is a statement about the run, not necessarily about production. If production
    // serves main's tip, the deploy landed and only a post-deploy check failed: the site is current
    // and a publish still needs a rebuild, so this is not an alarm and not a reason to refuse.
    if (servesMainTip({ servedSha, mainTip })) {
      if (published > 0) {
        return {
          action: "dispatch",
          reason: `the last deploy run finished ${last.conclusion} (run ${last.id}), but production serves main's tip ${String(mainTip).slice(0, 8)}: the deploy landed and a post-deploy check failed, so the site is current and this publish still needs a rebuild`,
          run: last,
          deployedDespiteRed: true,
        };
      }
      return {
        action: "skip",
        reason: `the last deploy run finished ${last.conclusion} (run ${last.id}), but production serves main's tip ${String(mainTip).slice(0, 8)} and nothing was published in this run, so the site is current`,
        run: last,
        deployedDespiteRed: true,
      };
    }
    const previousReported =
      previousRun &&
      previousRun.status === "completed" &&
      previousRun.conclusion === "failure" &&
      new Date(previousRun.created_at ?? 0).getTime() >= finishedAt(last);

    if (published > 0 || !previousReported) {
      return {
        action: "alarm",
        reason:
          `the last deploy finished ${last.conclusion} (run ${last.id}); not retrying it from a publisher tick. ` +
          `Production serves ${servedSha ? String(servedSha).slice(0, 8) : "an unread commit"}, main is at ` +
          `${mainTip ? String(mainTip).slice(0, 8) : "an unread commit"}: the site is behind`,
        run: last,
        alreadyReported: Boolean(previousReported),
      };
    }

    return {
      action: "skip",
      reason: `the failed deploy (run ${last.id}) was already reported; waiting for a fix, a successful deploy or new content`,
      run: last,
    };
  }

  if (!(published > 0)) {
    return { action: "skip", reason: "nothing published in this run, so the site is still current" };
  }

  return {
    action: "dispatch",
    reason: `published ${published} item${published === 1 ? "" : "s"}; rebuilding so the pages show them`,
  };
}

function appendSummary(text) {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (!path) return;
  try {
    appendFileSync(path, text + "\n");
  } catch {
    // A missing summary file must never fail the run.
  }
}

async function github(path, init = {}) {
  const token = process.env.GH_TOKEN;
  if (!token) throw new Error("GH_TOKEN is not set");
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${path} -> ${response.status} ${await response.text()}`);
  }
  return response;
}

export async function main() {
  console.log(`[rebuild-after-publish] start ${new Date().toISOString()} cwd=${process.cwd()} argv1=${process.argv[1] ?? "(none)"}`);
  await run();
}

/**
 * The commit production is serving, from the site's own health endpoint.
 *
 * A null here is "could not read", and decideDeploy treats it as "not serving main's tip" - the
 * conservative answer, because the alternative is dispatching on a guess about what is live.
 */
async function readServedCommit() {
  const base = (process.env.PRODUCTION_URL || process.env.SITE_URL || "https://zikrmediaofficial.dpdns.org").replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(15_000) });
    const body = await res.json().catch(() => null);
    return typeof body?.commit === "string" && body.commit ? body.commit : null;
  } catch {
    return null;
  }
}

/** The commit main is at. A null here is also "could not read", and reads the same way. */
async function readMainTip(repo, branch) {
  try {
    const ref = await github(`/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`).then(response => response.json());
    return typeof ref?.object?.sha === "string" ? ref.object.sha : null;
  } catch {
    return null;
  }
}

async function run() {
  const repo = process.env.GITHUB_REPOSITORY;
  // Production deploys from main since the trigger moved off the feature branch.
  const branch = process.env.PRODUCTION_BRANCH || "main";
  const deployWorkflow = process.env.DEPLOY_WORKFLOW || "deploy-cloudflare.yml";
  const publisherWorkflow = process.env.PUBLISHER_WORKFLOW || "publish-site-content.yml";
  const logPath = process.env.PUBLISH_LOG || "/tmp/publish.log";
  const currentRunId = process.env.GITHUB_RUN_ID;
  if (!repo) throw new Error("GITHUB_REPOSITORY is not set");

  let log = "";
  try {
    log = readFileSync(logPath, "utf8");
  } catch {
    // No log means no publish count; treat it as nothing published.
  }
  const published = publishedCountFromLog(log);

  const deployRuns = await github(
    `/repos/${repo}/actions/workflows/${deployWorkflow}/runs?branch=${encodeURIComponent(branch)}&per_page=10`,
  ).then(response => response.json());

  let previousRun = null;
  const own = await github(`/repos/${repo}/actions/workflows/${publisherWorkflow}/runs?per_page=10`).then(response => response.json());
  if (!Array.isArray(own?.workflow_runs)) {
    throw new Error(`could not read prior publisher history for ${publisherWorkflow}: response did not contain workflow_runs`);
  }
  previousRun = own.workflow_runs.find(run => String(run.id) !== String(currentRunId)) ?? null;

  // Compare the live site with the current branch tip on every publisher run, not only after a red
  // deploy. A green deploy can still be older than main, and a quiet publish log says nothing about
  // whether production is serving the code that was merged.
  const servedSha = await readServedCommit();
  const mainTip = await readMainTip(repo, branch);
  if (!servedSha) throw new Error("could not read production's commit from /api/health");
  if (!mainTip) throw new Error(`could not read ${branch}'s current commit from GitHub`);
  console.log(
    `[rebuild-after-publish] production serves ${String(servedSha).slice(0, 12)}, ${branch} is at ${String(mainTip).slice(0, 12)}`,
  );

  const decision = decideDeploy({
    published,
    deploys: deployRuns.workflow_runs ?? [],
    servedSha,
    mainTip,
    previousRun,
    currentSha: process.env.GITHUB_SHA ?? null,
    // This step runs after the site publish, so "now" is at or after the moment the rows were written.
    // A deploy created after it necessarily read a database that contained them.
    publishedAt: process.env.PUBLISH_COMPLETED_AT || new Date().toISOString(),
  });
  console.log(`[rebuild-after-publish] published=${published} action=${decision.action}: ${decision.reason}`);

  if (decision.action === "alarm") {
    if (decision.mainBehind) {
      const heading = decision.alreadyReported ? "Production still differs from main" : "Production differs from main";
      appendSummary(`### ${heading}\n\n${decision.reason}\n\nThis difference was not retried from a publisher tick.`);
      console.error(`::error::${decision.reason}`);
      process.exitCode = 1;
      return;
    }
    // The heading used to be "Deploy needs a human" and nothing else. Next to a bare red step it
    // reads as a diagnosis when it is only a state, and on 2026-12-19 it cost an investigation:
    // the reader saw the summary and never the annotation below it, which named the failed run and
    // the reason. The heading now says where the reason is.
    const heading = decision.alreadyReported ? "Deploy still needs a human" : "Deploy needs a human";
    appendSummary(
      `### ${heading} (run ${decision.run.id})\n\n` +
        `The last deploy on ${branch} finished ${decision.run.conclusion}: ${decision.run.html_url}\n` +
        `**The reason is in this step's annotation above** - the \`::error\` line names the failed run. This summary is not the diagnosis.\n` +
        `The publisher will not retry it. Published content is not live until that deploy succeeds.`,
    );
    console.error(
      `::error::Last deploy on ${branch} finished ${decision.run.conclusion} (${decision.run.html_url}). Not retrying from a publisher tick; fix the deploy and push.`,
    );
    process.exitCode = 1;
    return;
  }

  if (decision.action === "skip") {
    appendSummary(`### No rebuild\n\n${decision.reason}`);
    if (decision.covered) {
      appendSummary(`Deploy run ${decision.run.html_url ?? `run ${decision.run.id}`} carries this publish; no rebuild was needed.`);
    }
    return;
  }

  if (decision.behindInflight) {
    appendSummary(
      `### Rebuild dispatched behind a running deploy\n\n${decision.reason}\n\nDeploy run: ${decision.run.html_url ?? `run ${decision.run.id}`}`,
    );
  }

  if (process.env.DRY_RUN === "1") {
    console.log(`[rebuild-after-publish] DRY_RUN=1, would dispatch ${deployWorkflow} on ${branch}`);
    return;
  }

  const newestBefore = deployRuns.workflow_runs?.[0]?.id ?? null;

  await github(`/repos/${repo}/actions/workflows/${deployWorkflow}/dispatches`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: branch }),
  });

  // The dispatch request succeeding is not a deploy. This used to be best effort for the link
  // only: a POST that GitHub accepted while no run started (workflow disabled, permissions
  // changed) left the publisher green and the pages stale. Read the run list back and require a
  // new run to be there, so the failure is loud on the run that caused it.
  //
  // A dispatched run is not in the list the instant the dispatch returns: GitHub registers it a
  // second or two later. Reading the list once, immediately, is a race, and on 2026-12-17 it lost
  // one: the publisher dispatched at 18:01:10, deploy run 50120784684 appeared at 18:01:11, the
  // single read at 18:01:12 said "no new run appeared", and a run that published one item and
  // started a deploy was marked failed. So the list is read until the run appears or the window
  // closes, and only then is "no new run" a finding.
  let url = "";
  let started = false;
  try {
    for (let attempt = 0; attempt < DISPATCH_VISIBILITY_ATTEMPTS; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, DISPATCH_VISIBILITY_DELAY_MS));
      const after = await github(
        `/repos/${repo}/actions/workflows/${deployWorkflow}/runs?branch=${encodeURIComponent(branch)}&per_page=1`,
      ).then(response => response.json());
      const newest = after.workflow_runs?.[0];
      started = Boolean(newest) && String(newest.id) !== String(newestBefore ?? "");
      if (started) {
        url = newest.html_url ?? "";
        break;
      }
    }
  } catch (error) {
    console.error(`::error::dispatched ${deployWorkflow} on ${branch} but could not read the run list back: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    return;
  }
  if (!started) {
    console.error(
      `::error::dispatched ${deployWorkflow} on ${branch} after publishing ${published} item${published === 1 ? "" : "s"}, but no new run appeared; the published content is not live`,
    );
    appendSummary(`### Rebuild did not start\n\n${decision.reason}\nThe dispatch request was accepted but no new deploy run appeared. Published content is not live.`);
    process.exitCode = 1;
    return;
  }
  console.log(`[rebuild-after-publish] dispatched ${deployWorkflow} on ${branch}${url ? ` (${url})` : ""}`);
  appendSummary(`### Rebuild dispatched\n\n${decision.reason}\n${url ? `Deploy run: ${url}` : ""}`);
}

/**
 * Whether this file was run as the script, rather than imported by a test.
 *
 * It used to compare `import.meta.url` against `file://${process.argv[1]}` as a string. On a runner
 * whose argv[1] is a relative path, a symlink, or a path with a different case, that comparison is
 * false and main() never runs: the step exits 0 having done nothing, or fails having said nothing.
 * A silent no-op is the same shape as the silent failure this file is being fixed for, so the test
 * is now on the real paths, and it says which case it took.
 */
export function describeInvocation(argv1, moduleUrl) {
  if (!argv1) return { runs: false, reason: "no script argument" };
  if (moduleUrl === `file://${argv1}`) return { runs: true, reason: "argv matches the module url" };
  try {
    const scriptPath = realpathSync(argv1);
    const modulePath = realpathSync(fileURLToPath(moduleUrl));
    return scriptPath === modulePath
      ? { runs: true, reason: "argv resolves to this file" }
      : { runs: false, reason: `argv resolves to ${scriptPath}, not this file` };
  } catch (error) {
    return { runs: false, reason: `argv could not be resolved (${error instanceof Error ? error.message : String(error)})` };
  }
}

const invocation = describeInvocation(process.argv[1], import.meta.url);
if (invocation.runs) {
  // Every exit path prints its reason, including the paths that think they cannot fail. A step that
  // ends red with no ::error anywhere forces the next person to reconstruct the night from the queue.
  // Installed only when this file runs as the script: a test that imports it must keep its own
  // failures, not have them turned into annotations by a module it loaded.
  process.on("unhandledRejection", (reason) => {
    console.error(`::error::rebuild-after-publish hit an unhandled rejection: ${reason instanceof Error ? reason.stack ?? reason.message : String(reason)}`);
    process.exitCode = 1;
  });
  process.on("uncaughtException", (error) => {
    console.error(`::error::rebuild-after-publish hit an uncaught exception: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    process.exitCode = 1;
  });
  main()
    .catch(error => {
      console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    })
    // Printed on every path, so the log always says how this ended, including a silent zero.
    .finally(() => console.log(`[rebuild-after-publish] done exit=${process.exitCode ?? 0}`));
} else if (process.env.GITHUB_ACTIONS === "true") {
  // Never silent on a runner. An imported module is expected in a test, but a step that did not run
  // its script must leave a line saying so, or the run page shows a failure with no stated reason.
  console.log(`[rebuild-after-publish] not run as the script: ${invocation.reason}; nothing was rebuilt`);
}
