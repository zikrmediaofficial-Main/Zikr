#!/usr/bin/env node
// A heartbeat, so "when did this last actually run" is a query and not an inference.
//
// The Supabase production health gate went three and a half hours without a run on 18 December,
// and nothing said so. Absence looked exactly like health: a monitor that has stopped and a
// monitor that has found nothing wrong both produce no output. This writes a durable record of
// each run and fails loudly when the record is older than the schedule allows.
//
// The record lives on a branch of its own (`ops/heartbeat`), not on main: a heartbeat commit on
// main would trigger the very workflows it is meant to watch, and a heartbeat that only exists in
// a run's own log cannot be read by anything that has stopped running. It is written and read
// through the GitHub contents API, so it is durable, outside the workflow that writes it, and
// readable by a watchdog that has no other relationship to that workflow.
//
// The rule itself is a pure function, `staleness`, so it can be exercised without a network.

const BRANCH = "ops/heartbeat";
const DIR = "ops/heartbeats";

/** Parse a heartbeat file, or say why it is not one. */
export function parseHeartbeat(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, reason: "the heartbeat file is not JSON" };
  }
  if (!value || typeof value !== "object") return { ok: false, reason: "the heartbeat file is not an object" };
  const lastRunAt = value.lastRunAt;
  if (typeof lastRunAt !== "string" || !Number.isFinite(Date.parse(lastRunAt))) {
    return { ok: false, reason: "the heartbeat carries no readable lastRunAt" };
  }
  return { ok: true, record: value, lastRunAt: Date.parse(lastRunAt) };
}

/**
 * Is this heartbeat stale? A missing or unreadable record is stale, never fresh: a check that
 * cannot read the evidence has not found the thing healthy, it has failed to look.
 */
export function staleness(text, nowMs, maxAgeMinutes) {
  if (text === null || text === undefined) {
    return { stale: true, ageMinutes: null, reason: "no heartbeat has ever been written" };
  }
  const parsed = parseHeartbeat(text);
  if (!parsed.ok) return { stale: true, ageMinutes: null, reason: parsed.reason };
  const ageMinutes = Math.floor((nowMs - parsed.lastRunAt) / 60_000);
  if (ageMinutes > maxAgeMinutes) {
    return { stale: true, ageMinutes, reason: `the last run was ${ageMinutes} minutes ago, and the schedule allows ${maxAgeMinutes}`, record: parsed.record };
  }
  return { stale: false, ageMinutes, reason: `the last run was ${ageMinutes} minutes ago`, record: parsed.record };
}

function apiUrl(path) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error("GITHUB_REPOSITORY is not set");
  return `https://api.github.com/repos/${repo}${path}`;
}

function token() {
  const value = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!value) throw new Error("GH_TOKEN (or GITHUB_TOKEN) is not set");
  return value;
}

/**
 * The heartbeat ref is durable storage outside main. It is deliberately separate from the
 * source branch so a heartbeat commit cannot trigger the workflows it is monitoring. If the
 * ref was removed or has never been provisioned, bootstrap it from the current main tip.
 *
 * Multiple scheduled writers may race on the first run. A losing POST (422/409) is accepted
 * only after a fresh GET proves the ref now exists.
 */
export async function ensureHeartbeatBranch(): Promise<void> {
  const headers = {
    authorization: `Bearer ${token()}`,
    accept: "application/vnd.github+json",
    "content-type": "application/json",
  };
  const refUrl = apiUrl(`/git/ref/heads/${encodeURIComponent(BRANCH)}`);
  const existing = await fetch(refUrl, { headers });
  if (existing.ok) return;
  if (existing.status !== 404) {
    throw new Error(`checking heartbeat branch ${BRANCH} answered ${existing.status}: ${(await existing.text()).slice(0, 200)}`);
  }

  const mainResponse = await fetch(apiUrl("/git/ref/heads/main"), { headers });
  if (!mainResponse.ok) {
    throw new Error(`reading main to initialize heartbeat branch answered ${mainResponse.status}: ${(await mainResponse.text()).slice(0, 200)}`);
  }
  const mainRef = await mainResponse.json();
  const sha = mainRef?.object?.sha;
  if (typeof sha !== "string" || !/^[0-9a-f]{40}$/i.test(sha)) {
    throw new Error("GitHub main ref response did not contain a valid commit SHA; heartbeat branch was not created.");
  }

  const created = await fetch(apiUrl("/git/refs"), {
    method: "POST",
    headers,
    body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha }),
  });
  if (created.ok) return;
  if (created.status === 409 || created.status === 422) {
    const raced = await fetch(refUrl, { headers });
    if (raced.ok) return;
    throw new Error(`creating heartbeat branch lost a concurrent-create race, but ${BRANCH} is still unavailable (HTTP ${raced.status}): ${(await raced.text()).slice(0, 200)}`);
  }
  throw new Error(`creating heartbeat branch ${BRANCH} answered ${created.status}: ${(await created.text()).slice(0, 200)}`);
}

async function readFile(name) {
  const response = await fetch(apiUrl(`/contents/${DIR}/${name}.json?ref=${BRANCH}`), {
    headers: { authorization: `Bearer ${token()}`, accept: "application/vnd.github+json" },
  });
  if (response.status === 404) return { text: null, sha: null };
  if (!response.ok) throw new Error(`reading the heartbeat answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const body = await response.json();
  return { text: Buffer.from(body.content ?? "", "base64").toString("utf8"), sha: body.sha ?? null };
}

async function writeFile(name, record) {
  let existing = await readFile(name);
  if (!existing.sha) {
    await ensureHeartbeatBranch();
    existing = await readFile(name);
  }
  const body = {
    message: `heartbeat: ${name} ran at ${record.lastRunAt}`,
    content: Buffer.from(`${JSON.stringify(record, null, 2)}\n`, "utf8").toString("base64"),
    branch: BRANCH,
  };
  if (existing.sha) body.sha = existing.sha;
  const response = await fetch(apiUrl(`/contents/${DIR}/${name}.json`), {
    method: "PUT",
    headers: { authorization: `Bearer ${token()}`, accept: "application/vnd.github+json", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`writing the heartbeat answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1] ?? fallback;
}

async function main() {
  const command = process.argv[2];
  const name = arg("name");
  const maxAgeMinutes = Number(arg("max-age-minutes", "0"));
  if (!command || !name) {
    console.error("usage: heartbeat.mjs <write|check> --name <name> --max-age-minutes <n>");
    process.exit(2);
  }
  if (command === "write") {
    const record = {
      name,
      lastRunAt: new Date().toISOString(),
      workflow: process.env.GITHUB_WORKFLOW ?? null,
      runId: process.env.GITHUB_RUN_ID ?? null,
      runUrl: process.env.GITHUB_RUN_ID
        ? `${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
        : null,
      conclusion: arg("conclusion", null),
    };
    await writeFile(name, record);
    console.log(`heartbeat written for ${name} at ${record.lastRunAt}`);
    return;
  }
  if (command === "check") {
    if (!(maxAgeMinutes > 0)) throw new Error("--max-age-minutes is required for check");
    const { text } = await readFile(name);
    const verdict = staleness(text, Date.now(), maxAgeMinutes);
    if (verdict.stale) {
      console.error(`::error::STALE HEARTBEAT: ${name} - ${verdict.reason}. A monitor that stopped and a monitor that found nothing look the same from outside; this is the difference.`);
      process.exit(1);
    }
    console.log(`heartbeat ok: ${name} - ${verdict.reason}`);
    return;
  }
  console.error(`unknown command: ${command}`);
  process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(`::error::heartbeat: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
