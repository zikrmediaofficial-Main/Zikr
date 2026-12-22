#!/usr/bin/env node
/**
 * A release that starts before its own gates are posted turns a timing accident into a red run.
 *
 * On 2026-12-21 the release was dispatched on main's tip at 06:49:54Z. The ZIKR Quality Gate and
 * the CI Mirror for that same commit had been queued since 06:46:29Z and had not started: the
 * runner pool was busy with the pull requests that had just merged. The release's first gate step
 * ran at 06:50:17Z, found no statuses at all on the commit, and failed with "Required commit
 * statuses are not all successful. Missing: ci/circleci: ...". Nothing was wrong with the commit
 * and nothing was wrong with the gates - they simply did not exist yet - but the run was red, and
 * a red release run is a thing people stop reading.
 *
 * So the wait happens before the judgement, not instead of it: this step blocks until the four
 * required contexts and the ZIKR / Quality Gate exist on this exact commit, then exits 0 and lets
 * the existing verification judge them. A gate that is red is not waited out - it stops the run
 * immediately and names itself, because a failing gate is an answer, not a delay.
 *
 * Usage: node scripts/wait-for-release-gates.mjs [--timeout-minutes 25] [--interval-seconds 20]
 * Requires GH_TOKEN, GITHUB_SHA, GITHUB_REPOSITORY. GITHUB_API_URL is optional.
 */

const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : Number(process.argv[index + 1]);
};

const TIMEOUT_MINUTES = arg("timeout-minutes", 25);
const INTERVAL_SECONDS = arg("interval-seconds", 20);

const token = process.env.GH_TOKEN;
const sha = process.env.GITHUB_SHA;
const repo = process.env.GITHUB_REPOSITORY;
const api = process.env.GITHUB_API_URL || "https://api.github.com";

if (!token || !sha || !repo) {
  console.error("GH_TOKEN, GITHUB_SHA and GITHUB_REPOSITORY are required.");
  process.exit(1);
}

// Each required context may be published by CircleCI or by the GitHub CI mirror, under the same
// name in its own namespace. The release judges them by the same rule the next step uses.
const REQUIRED = {
  "ci/circleci: config-guard": "ci/github: config-guard",
  "ci/circleci: source-verify": "ci/github: source-verify",
  "ci/circleci: application-build-docs": "ci/github: application-build-docs",
  "ci/circleci: android-release-draft": "ci/github: android-release-draft",
};
const QUALITY_GATE = "ZIKR / Quality Gate";

const headers = {
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};

async function get(path) {
  const response = await fetch(`${api}${path}`, { headers });
  if (!response.ok) throw new Error(`${path} answered HTTP ${response.status}`);
  return response.json();
}

/** pending | success | failure, for one poll. Failure wins over pending so a red gate stops the wait. */
async function read() {
  const [status, checks] = await Promise.all([
    get(`/repos/${repo}/commits/${sha}/status`),
    get(`/repos/${repo}/commits/${sha}/check-runs?per_page=100`),
  ]);
  const states = new Map((status.statuses ?? []).map((item) => [item.context, item.state]));
  const missing = [];
  const failed = [];
  for (const [name, twin] of Object.entries(REQUIRED)) {
    const state = states.get(name) ?? states.get(twin);
    if (state === undefined) missing.push(`${name} (or ${twin})`);
    else if (state !== "success") failed.push(`${name}=${state}`);
  }
  const gateRuns = (checks.check_runs ?? []).filter((run) => run.name === QUALITY_GATE && run.head_sha === sha);
  if (gateRuns.length === 0) {
    missing.push(QUALITY_GATE);
  } else {
    const latest = gateRuns.reduce((a, b) => ((a.started_at ?? "") > (b.started_at ?? "") ? a : b));
    if (latest.status === "completed" && latest.conclusion !== "success") {
      failed.push(`${QUALITY_GATE}=${latest.conclusion}`);
    } else if (latest.status !== "completed") {
      missing.push(`${QUALITY_GATE} (${latest.status})`);
    }
  }
  return { missing, failed };
}

const deadline = Date.now() + TIMEOUT_MINUTES * 60 * 1000;
let attempt = 0;
let lastMissing = [];

for (;;) {
  attempt += 1;
  let reading;
  try {
    reading = await read();
  } catch (error) {
    // A read that failed is not a gate that failed: retry until the deadline, then report it.
    console.log(`[release-gates] attempt ${attempt}: ${error.message}`);
    if (Date.now() >= deadline) {
      console.error(`[release-gates] could not read the gates for ${sha} within ${TIMEOUT_MINUTES} minutes: ${error.message}`);
      process.exit(1);
    }
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_SECONDS * 1000));
    continue;
  }

  if (reading.failed.length > 0) {
    console.error(`[release-gates] a required gate is red on ${sha}: ${reading.failed.join(", ")}`);
    process.exit(1);
  }
  if (reading.missing.length === 0) {
    console.log(`[release-gates] all required gates are posted and green on ${sha} after ${attempt} poll(s).`);
    process.exit(0);
  }

  lastMissing = reading.missing;
  if (Date.now() >= deadline) {
    console.error(
      `[release-gates] gave up after ${TIMEOUT_MINUTES} minutes waiting for ${sha}. Still missing: ${lastMissing.join(", ")}.`,
    );
    process.exit(1);
  }
  console.log(`[release-gates] attempt ${attempt}: waiting on ${lastMissing.join(", ")}`);
  await new Promise((resolve) => setTimeout(resolve, INTERVAL_SECONDS * 1000));
}
