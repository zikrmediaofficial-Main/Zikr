import test from "node:test";
import assert from "node:assert/strict";
import { waitForCloudflareDeploymentReady } from "../verify-cloudflare-deployment-ready.mjs";

/**
 * The release refuses unless the Worker it looks for is the one that served the approved commit.
 *
 * The name is supplied by the workflow's job-level EXPECTED_WORKER_NAME. On 2026-12-18 a survey of
 * every workflow flag and environment variable found that variable set and read by nothing: the step
 * that does this check hard-coded the same value a second time, so the name read like a guarantee and
 * made none. The wiring now passes the job's name into the check, and these two cases are what proves
 * a wrong name fails rather than passing quietly.
 *
 * A wrong name is not hypothetical. It is one rename away: the admin Worker is a second script in the
 * same account, and a release pointed at it would verify a deployment that is not the one answering
 * the site.
 */
const SHA = "a".repeat(40);

function stubFetch({ scriptName, deploymentName = scriptName, commit = SHA, deploymentsStatus = 200 }) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    if (String(url).includes("/workers/scripts/")) {
      if (String(url).includes(`/scripts/${deploymentName}/deployments`) === false || deploymentsStatus !== 200) {
        return { ok: false, status: 404, json: async () => ({}) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, result: { deployments: [{ id: "dep-1", versions: [{ percentage: 100, version_id: "v1" }] }] } }),
      };
    }
    if (String(url).includes("/api/health")) {
      return { ok: true, status: 200, json: async () => ({ commit }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  return { impl, calls };
}

test("the approved commit on the expected Worker passes", async () => {
  const { impl, calls } = stubFetch({ scriptName: "zikr" });
  const result = await waitForCloudflareDeploymentReady({
    accountId: "acct", scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA,
    siteUrl: "https://zikrmediaofficial.dpdns.org", fetchImpl: impl, attempts: 1, delayMs: 0,
  });
  assert.equal(result.tag, SHA);
  assert.ok(calls.some((u) => u.includes("/workers/scripts/zikr/deployments")), "the lookup names the expected Worker");
});

test("a wrong Worker name fails the release and names the script it looked for", async () => {
  const { impl } = stubFetch({ scriptName: "zikr-admin", deploymentName: "zikr" });
  await assert.rejects(
    () => waitForCloudflareDeploymentReady({
      accountId: "acct", scriptName: "zikr-admin", apiToken: "t", expectedCommitSha: SHA,
      siteUrl: "https://zikrmediaofficial.dpdns.org", fetchImpl: impl, attempts: 1, delayMs: 0,
    }),
    (error) => {
      assert.match(error.message, /HTTP 404/);
      assert.match(error.message, /zikr-admin/, "the failure names the Worker it looked for");
      return true;
    },
  );
});

test("a Worker serving a different commit fails and names both commits", async () => {
  const { impl } = stubFetch({ scriptName: "zikr", commit: "b".repeat(40) });
  await assert.rejects(
    () => waitForCloudflareDeploymentReady({
      accountId: "acct", scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA,
      siteUrl: "https://zikrmediaofficial.dpdns.org", fetchImpl: impl, attempts: 1, delayMs: 0,
    }),
    (error) => {
      assert.match(error.message, new RegExp(SHA));
      assert.match(error.message, new RegExp("b".repeat(40)));
      return true;
    },
  );
});
