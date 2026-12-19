#!/usr/bin/env node
/**
 * Notice when production is behind main, and say so.
 *
 * On 2026-12-18 the licences page sat merged and invisible for an hour, three deploys failed in a
 * row on their own gate, and a publish nearly left a film unverified - every one of those was a
 * moment where production trailed main and nothing was watching.
 *
 * The first version of this file fixed that by DISPATCHING the deploy when the two commits differed.
 * That was wrong twice over. The push trigger is off because the owner asked that merging stop
 * deploying until he says the word, and a health check that can deploy is a second, quieter answer to
 * a question he has answered himself. It also cannot work: site-health runs with the workflow token,
 * which answers `403 Resource not accessible by integration` on a dispatch, so the check went red
 * every fifteen minutes about a state that was true, expected, and not its to change.
 *
 * So this reports and stops. The verdict is deliberately green: merges not deploying is the designed
 * behaviour today, so "production is N commits behind main" is a fact to print, not a failure. What
 * would be red is an unknown - if either commit cannot be read, that is said out loud rather than
 * passing as agreement.
 *
 * A red every fifteen minutes about an expected state is the metronome the slot guard was fixed to
 * stop being, and the same rule applies here: alarm on the transition, not on the condition.
 */
import "../ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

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

  // How far behind, by compare rather than by counting commits by hand: `behind_by` is the number of
  // commits main carries that production does not, which is the sentence a person wants to read.
  let behind = null;
  try {
    const compare = await github(`/repos/${REPO}/compare/${served}...${head}`);
    behind = typeof compare.behind_by === "number" ? compare.behind_by : null;
  } catch (error) {
    console.log(`[deploy-drift] could not compare the two commits (${error.message}); reporting the pair only`);
  }

  const active = await activeDeploy();
  const activeNote = active
    ? ` A deploy run ${active.id} is ${active.status} on ${String(active.head_sha ?? "").slice(0, 8)}.`
    : "";
  const line =
    `[deploy-drift] production is ${behind === null ? "behind" : behind + " commit(s) behind"} main: ` +
    `served ${served.slice(0, 8)}, main ${head.slice(0, 8)}. Deploys are held by the owner, so this is a ` +
    `report, not a failure.${activeNote}`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n");
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  main().catch(error => {
    // An unknown is said out loud and is not a pass - but it is also not this step's job to fail the
    // health check: the probe above owns "the site is down", and this step owns "which commit".
    console.log(`::warning::[deploy-drift] could not judge the drift: ${error.message}`);
  });
}
