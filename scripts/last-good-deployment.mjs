#!/usr/bin/env node
/**
 * The last deployment that passed its gates, and the rollback that returns to it.
 *
 * On 2026-12-14 deploy run 49331504881 failed its contrast net, and the rollback step reported
 * success while leaving the failed build live. Wrangler's own log says why: the run uploaded
 * version ba8ed916 at 16:28:03, the commit stamp then wrote a secret at 16:29:08, which creates
 * another version (34b5c68c) from the same build, and at 16:36:10 `wrangler rollback` chose
 * "the previous version" - ba8ed916, a version that same run had created thirteen minutes
 * earlier. A rollback that lands on the build it is rolling back is worse than no rollback,
 * because the green step is the thing everyone checks afterwards.
 *
 * So a rollback names its target instead of asking for "the previous one":
 *
 *   record    Read the deployment both Workers are serving right now and write it to a file.
 *             The deploy job uploads that file as the `last-good-deployment` artifact, and only
 *             when every gate has passed.
 *   rollback  Read that record, deploy the recorded version id at 100% through the deployments
 *             API for both Workers, then read the deployments back and fail if the live version
 *             is not the one it asked for. A no-op rollback is an error here, not a success.
 *
 * A version id is the right thing to record rather than a build: a version carries its own
 * bindings, so deploying it restores code and environment together, and it cannot land on a
 * build from the run that is failing.
 *
 * Usage:
 *   node scripts/last-good-deployment.mjs record   --out /tmp/last-good-deployment.json
 *   node scripts/last-good-deployment.mjs rollback --record /tmp/last-good-deployment.json \
 *                                                 --message "auto-rollback: ..."
 *
 * Environment: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN. CLOUDFLARE_API_BASE_URL overrides
 * the API root so the tests can point this at a stub.
 */

import { readFileSync, writeFileSync } from "node:fs";

/** Public Worker first, then the admin Worker: the pair ends on one build, never split. */
export const SCRIPTS = ["zikr", "zikr-admin"];

const DEFAULT_API_BASE = "https://api.cloudflare.com/client/v4";

function option(name, fallback = undefined) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`--${name} needs a value`);
  }
  return value;
}

function accountId() {
  const value = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!value) throw new Error("CLOUDFLARE_ACCOUNT_ID is not set");
  return value;
}

async function call(method, path, body) {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error("CLOUDFLARE_API_TOKEN is not set");
  const base = process.env.CLOUDFLARE_API_BASE_URL || DEFAULT_API_BASE;
  const response = await fetch(base + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }
  if (!response.ok || !payload?.success) {
    const detail =
      payload?.errors?.map((entry) => entry?.message).filter(Boolean).join("; ") ||
      text.slice(0, 200) ||
      "no body";
    throw new Error(`${method} ${path} answered ${response.status}: ${detail}`);
  }
  return payload.result;
}

/** The deployment a script is serving now: its id and the version that carries the traffic. */
export async function liveDeployment(script) {
  const result = await call(
    "GET",
    `/accounts/${accountId()}/workers/scripts/${script}/deployments`,
  );
  const deployment = result?.deployments?.[0];
  const versions = deployment?.versions ?? [];
  const serving = versions.find((entry) => Number(entry.percentage) === 100) ?? versions[0];
  if (!deployment || !serving?.version_id) {
    throw new Error(`${script} has no live deployment to read`);
  }
  return {
    deploymentId: deployment.id ?? null,
    versionId: serving.version_id,
    createdAt: deployment.created_on ?? null,
  };
}

/**
 * The newest deployment of this script that is not the version it is already serving. This is
 * the fallback for a rollback with no record and for a record that names the live version, and
 * it is deliberately version-aware: "the previous deployment" is usually the same build when
 * the run wrote a binding after its upload.
 */
export async function previousVersion(script, liveVersionId) {
  const result = await call(
    "GET",
    `/accounts/${accountId()}/workers/scripts/${script}/deployments`,
  );
  for (const deployment of result?.deployments ?? []) {
    const versions = deployment?.versions ?? [];
    const serving = versions.find((entry) => Number(entry.percentage) === 100) ?? versions[0];
    if (serving?.version_id && serving.version_id !== liveVersionId) {
      return { versionId: serving.version_id, deploymentId: deployment.id ?? null };
    }
  }
  return null;
}

export async function deployVersion(script, versionId, message) {
  // The body wrangler itself sends for `versions deploy`: strategy percentage, one version at
  // 100, and the message in the deployment's annotations.
  return call("POST", `/accounts/${accountId()}/workers/scripts/${script}/deployments`, {
    strategy: "percentage",
    versions: [{ version_id: versionId, percentage: 100 }],
    annotations: message ? { "workers/message": message } : {},
  });
}

function readRecord(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

async function record(outPath, after) {
  const record = {
    commit: process.env.GITHUB_SHA || null,
    recordedAt: new Date().toISOString(),
    workers: {},
  };
  for (const script of SCRIPTS) {
    record.workers[script] = await liveDeployment(script);
  }
  // The record must describe the deployment this run made, not whatever happened to be live
  // when the step ran. A green run has just deployed both Workers, so both deployments are
  // seconds old; one older than the run means an upload reported success without landing and
  // the pair is already two builds apart. Recording that would make the next rollback restore
  // a mismatch, which is the fault this whole file exists to stop.
  if (after) {
    const floor = Date.parse(after);
    if (Number.isNaN(floor)) throw new Error(`--after is not a timestamp: ${after}`);
    for (const script of SCRIPTS) {
      const { createdAt } = record.workers[script];
      const created = createdAt ? Date.parse(createdAt) : NaN;
      if (!(created >= floor)) {
        throw new Error(
          `${script} is serving a deployment created ${createdAt ?? "<unknown>"}, before this run started (${after}). The two Workers are not both on this run's build, so it cannot be recorded as the last good deployment.`,
        );
      }
    }
  }
  writeFileSync(outPath, `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

async function rollback(recordPath, message) {
  const record = readRecord(recordPath);
  if (record?.workers) {
    console.log(
      `last good deployment: commit ${record.commit ?? "<unknown>"}, recorded ${record.recordedAt ?? "<unknown>"}`,
    );
  } else {
    console.log(
      `::warning::No last-good-deployment record at ${recordPath}; falling back to the newest deployment of each Worker that is not the version it is serving.`,
    );
  }

  const failures = [];
  for (const script of SCRIPTS) {
    try {
      const live = await liveDeployment(script);
      let target = record?.workers?.[script]?.versionId ?? null;
      if (!target || target === live.versionId) {
        const fallback = await previousVersion(script, live.versionId);
        if (!fallback) {
          failures.push(
            `${script} is already serving ${live.versionId} and no other version exists, so the rollback would be a no-op`,
          );
          break;
        }
        target = fallback.versionId;
      }
      console.log(`${script}: ${live.versionId} -> ${target}`);
      await deployVersion(script, target, message);
      const after = await liveDeployment(script);
      if (after.versionId !== target) {
        failures.push(
          `${script} still serves ${after.versionId} after the rollback asked for ${target}`,
        );
        break;
      }
      console.log(`${script}: now serving ${after.versionId}`);
    } catch (error) {
      failures.push(`${script}: ${error.message}`);
      break;
    }
  }

  if (failures.length) {
    for (const failure of failures) console.error(`::error::${failure}`);
    if (failures.some((failure) => failure.startsWith("zikr-admin"))) {
      console.error(
        "::error::The public Worker may have rolled back while the admin Worker did not, so /admin can serve a build whose client assets the public Worker no longer has. Redeploy both from the last good commit before anything else.",
      );
    }
    return 1;
  }
  console.log("Both Workers are serving the last good deployment.");
  return 0;
}

async function main() {
  const command = process.argv[2];
  if (command === "record") {
    const out = option("out");
    if (!out) throw new Error("record needs --out");
    const written = await record(out, option("after"));
    console.log(JSON.stringify(written));
    return 0;
  }
  if (command === "rollback") {
    return rollback(option("record"), option("message", ""));
  }
  throw new Error(`unknown command ${command ?? "<none>"}: expected record or rollback`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(`::error::${error.message}`);
      process.exitCode = 1;
    });
}
