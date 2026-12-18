#!/usr/bin/env node
/**
 * Notice when production is behind main, and put it right.
 *
 * On 2026-12-18 the licences page sat merged and invisible for an hour, three deploys failed in a
 * row on their own gate, and a publish nearly left a film unverified - every one of those was a
 * moment where production trailed main and nothing was watching. site-health already reads
 * /api/health and reports the served commit, but reporting is half a mechanism: it tells you the
 * thing is wrong and leaves it wrong.
 *
 * So this compares the served commit against main's head and dispatches the deploy when they differ.
 * It uses the dispatch rather than a push because the push trigger is deliberately off and that
 * switch belongs to the owner.
 *
 * It runs as a step of site-health.yml rather than in a scheduled job of its own: that job already
 * holds the served commit and already runs every fifteen minutes, and a second watcher reading the
 * same endpoint for the same fact would leave the next person guessing which one owns production.
 *
 * Three guards, for the same reasons the publisher's rebuild has them:
 *   1. Never stack: if a deploy run is queued or running, do nothing - it may already be carrying
 *      this.
 *   2. Never retry a failed deploy from here. A failure is a person's to read; a loop that redeploys
 *      over a red gate is how a bad tree reaches production at 04:00.
 *   3. Say what it did, once, in the log and the job summary - a dispatch nobody can see is the
 *      silence this was written to remove.
 */

const SITE_URL = process.env.SITE_URL || "https://zikrmediaofficial.dpdns.org";
const REPO = process.env.GITHUB_REPOSITORY || "zikrmediaofficial-Main/Zikr";
const DEPLOY_WORKFLOW = process.env.DEPLOY_WORKFLOW || "deploy-cloudflare.yml";
const BRANCH = process.env.BRANCH || "main";
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const SMOKE = process.env.ZIKR_CI_SMOKE_TOKEN;

/** A browser user agent: the zone answers a plain curl with 403 by design. */
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

async function github(path, init = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new Error(`${path} answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
  return response.json();
}

export async function servedCommit() {
  const headers = { "User-Agent": UA };
  if (SMOKE) headers["x-zikr-smoke"] = SMOKE;
  const response = await fetch(`${SITE_URL}/api/health`, { headers });
  if (!response.ok) throw new Error(`/api/health answered ${response.status}`);
  const body = await response.json();
  return String(body.commit ?? "");
}

export async function mainHead() {
  const ref = await github(`/repos/${REPO}/git/ref/heads/${BRANCH}`);
  return String(ref.object.sha ?? "");
}

export async function activeDeploy() {
  const runs = await github(
    `/repos/${REPO}/actions/workflows/${DEPLOY_WORKFLOW}/runs?branch=${encodeURIComponent(BRANCH)}&per_page=5`,
  );
  return (runs.workflow_runs ?? []).find(run =>
    ["queued", "in_progress", "requested", "waiting", "pending"].includes(run.status),
  );
}

async function main() {
  const [served, head] = await Promise.all([servedCommit(), mainHead()]);
  console.log(`[deploy-drift] served ${served.slice(0, 8)} main ${head.slice(0, 8)}`);

  if (!served || !head) {
    console.log("[deploy-drift] could not read one of the two commits, so this run judged nothing");
    return;
  }
  if (served === head) {
    console.log("[deploy-drift] production is main: nothing to do");
    return;
  }

  const active = await activeDeploy();
  if (active) {
    console.log(
      `[deploy-drift] deploy run ${active.id} is ${active.status} on ${String(active.head_sha ?? "").slice(0, 8)}: it may already be carrying this, so nothing is dispatched`,
    );
    return;
  }

  await github(`/repos/${REPO}/actions/workflows/${DEPLOY_WORKFLOW}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: BRANCH }),
  });
  console.log(
    `[deploy-drift] DISPATCHED ${DEPLOY_WORKFLOW} on ${BRANCH}: production was ${served.slice(0, 8)}, main is ${head.slice(0, 8)}`,
  );
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  main().catch(error => {
    console.error(`[deploy-drift] failed: ${error.message}`);
    process.exit(1);
  });
}
