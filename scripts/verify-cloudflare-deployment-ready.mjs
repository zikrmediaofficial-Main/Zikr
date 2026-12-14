#!/usr/bin/env node

// Proves that the Worker serving production is running the exact commit this
// release approved. This is the Cloudflare replacement for the Vercel READY
// check the release used to run: same job, same strength, different host.
//
// The public Worker is deployed by `opennextjs-cloudflare deploy`, which cannot forward
// `--tag`, and the deploy then writes secrets, each of which creates a newer deployment
// annotated only `workers/triggered_by=secret`. A tag on the newest deployment therefore
// never holds. The proof is what the Worker itself serves: its /api/health reports the
// commit it was built from, and that must equal the approved full SHA. The newest
// deployment, whatever triggered it, must also carry all traffic, and the site must answer.

const API = "https://api.cloudflare.com/client/v4";

function requireSha(value, label) {
  const sha = String(value ?? "").trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error(`${label} must be a full 40-character lowercase hex commit SHA, got "${sha}"`);
  }
  return sha;
}

function normalizeSiteUrl(value) {
  const raw = String(value ?? "").trim();
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`site URL is not a valid URL: "${raw}"`);
  }
  if (url.protocol !== "https:") throw new Error(`site URL must use https: "${raw}"`);
  return url;
}

export async function waitForCloudflareDeploymentReady({
  accountId,
  scriptName,
  apiToken,
  expectedCommitSha,
  siteUrl,
  workerUrl = "https://zikr.mediaofficial.workers.dev",
  fetchImpl = fetch,
  attempts = 30,
  delayMs = 10_000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  if (!accountId) throw new Error("accountId is required");
  if (!scriptName) throw new Error("scriptName is required");
  if (!apiToken) throw new Error("apiToken is required");
  const sha = requireSha(expectedCommitSha, "expectedCommitSha");
  const site = normalizeSiteUrl(siteUrl);
  const worker = normalizeSiteUrl(workerUrl);
  const healthUrl = new URL("/api/health", worker).toString();

  const deploymentsUrl = `${API}/accounts/${accountId}/workers/scripts/${scriptName}/deployments`;

  let lastReason = "no deployment was read";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const response = await fetchImpl(deploymentsUrl, {
      headers: { Authorization: `Bearer ${apiToken}`, Accept: "application/json" },
    });
    if (!response.ok) {
      throw new Error(`Cloudflare deployments lookup failed with HTTP ${response.status} for ${scriptName}`);
    }
    const payload = await response.json();
    if (payload?.success !== true || !Array.isArray(payload.result?.deployments)) {
      throw new Error(`Cloudflare deployments lookup returned no deployment list for ${scriptName}`);
    }
    const latest = payload.result.deployments[0];
    if (!latest) {
      lastReason = "the Worker has no deployments yet";
    } else if (latest?.versions?.[0]?.percentage !== 100) {
      lastReason = "the newest deployment is not serving 100% of traffic yet";
    } else {
      let served = "";
      let healthStatus = 0;
      try {
        const health = await fetchImpl(healthUrl, { redirect: "follow", headers: { Accept: "application/json" } });
        healthStatus = health.status;
        served = String((await health.json())?.commit ?? "").trim();
      } catch {
        served = "";
      }
      if (healthStatus >= 400 || healthStatus === 0) {
        lastReason = `the Worker /api/health answered HTTP ${healthStatus}`;
      } else if (served !== sha) {
        lastReason = `the Worker reports commit "${served}", not the approved commit ${sha}`;
      } else {
        // The Worker's own hostname decides. The public domain sits behind Bot Fight Mode,
        // which answers a CI runner with a 403 challenge whatever the Worker serves (release
        // run 48284322012 proved it after a correct deploy), so it is probed for the log only.
        const page = await fetchImpl(worker.toString(), { redirect: "follow" });
        if (page.status >= 400) {
          lastReason = `the Worker answered HTTP ${page.status} after the deployment`;
        } else {
          let publicStatus = "unreachable";
          try {
            publicStatus = String((await fetchImpl(site.toString(), { redirect: "follow" })).status);
          } catch {}
          return { deploymentId: latest.id, tag: served, siteUrl: site.toString(), workerUrl: worker.toString(), publicStatus, versionId: latest?.versions?.[0]?.version_id };
        }
      }
    }
    if (attempt < attempts) await sleep(delayMs);
  }
  throw new Error(`Worker ${scriptName} never served the approved commit ${sha}: ${lastReason}`);
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const required = ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "EXPECTED_COMMIT_SHA", "EXPECTED_SITE_URL"];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    console.error(`Missing required environment variables: ${missing.join(", ")}`);
    process.exit(1);
  }
  try {
    const result = await waitForCloudflareDeploymentReady({
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
      apiToken: process.env.CLOUDFLARE_API_TOKEN,
      scriptName: process.env.EXPECTED_SCRIPT_NAME || "zikr",
      expectedCommitSha: process.env.EXPECTED_COMMIT_SHA,
      siteUrl: process.env.EXPECTED_SITE_URL,
      workerUrl: process.env.EXPECTED_WORKER_URL || undefined,
    });
    console.log(`PASS: ${result.workerUrl} serves the approved commit ${result.tag} (deployment ${result.deploymentId}). Public domain probe, informational only: HTTP ${result.publicStatus}.`);
  } catch (error) {
    console.error(`FAIL: ${error.message}`);
    process.exit(1);
  }
}
