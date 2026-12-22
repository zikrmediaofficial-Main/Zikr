import assert from "node:assert/strict";
import test from "node:test";
import { waitForCloudflareDeploymentReady } from "../verify-cloudflare-deployment-ready.mjs";

const SHA = "a".repeat(40);
const ACCOUNT = "c5e28f5162f5ab81b66d765d0f19047d";
const SITE = "https://zikrmediaofficial.dpdns.org";

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

// `triggeredBy` mirrors production: the newest deployment is a secret update that carries no
// workers/tag annotation at all, because opennextjs-cloudflare cannot forward --tag.
function deployment({ percentage = 100, id = "dep-1", triggeredBy = "secret" } = {}) {
  return {
    success: true,
    result: { deployments: [{ id, annotations: { "workers/triggered_by": triggeredBy }, versions: [{ version_id: "v-1", percentage }] }] },
  };
}

function route({ commit = SHA, healthStatus = 200, siteStatus = 200, dep = deployment() } = {}) {
  return async (url) => {
    const u = String(url);
    if (u.includes("/deployments")) return jsonResponse(dep);
    if (u.startsWith(`${SITE}/api/health`)) return { ok: healthStatus < 400, status: healthStatus, json: async () => ({ commit }) };
    if (u === `${SITE}/`) return { ok: siteStatus < 400, status: siteStatus, json: async () => ({}) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

const noSleep = async () => {};

test("passes when the Worker serves the approved commit, even though the newest deployment is an untagged secret update", async () => {
  const calls = [];
  const inner = route();
  const fetchImpl = async (url) => {
    calls.push(String(url));
    return inner(url);
  };
  const result = await waitForCloudflareDeploymentReady({
    accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: SITE, fetchImpl, sleep: noSleep,
  });
  assert.equal(result.tag, SHA);
  assert.equal(result.deploymentId, "dep-1");
  assert.equal(
    calls[0],
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/workers/scripts/zikr/deployments`,
    "the API must address the Worker deployments endpoint by account and script name",
  );
  assert.ok(
    calls[1].startsWith(`${SITE}/api/health`),
    "the commit must be read from the canonical host production serves, never from the workers.dev mirror the host guard refuses",
  );
  assert.equal(calls[2], `${SITE}/`, "the canonical host must answer after the commit is confirmed");
});

test("rejects an abbreviated or foreign commit served by the Worker instead of accepting a prefix", async () => {
  for (const commit of [SHA.slice(0, 7), "b".repeat(40), ""]) {
    await assert.rejects(
      waitForCloudflareDeploymentReady({
        accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: SITE,
        fetchImpl: route({ commit }), attempts: 2, sleep: noSleep,
      }),
      /never served the approved commit/,
      `a served commit of "${commit}" must not pass the readiness gate`,
    );
  }
});

test("rejects a Worker whose health endpoint errors", async () => {
  await assert.rejects(
    waitForCloudflareDeploymentReady({
      accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: SITE,
      fetchImpl: route({ healthStatus: 503 }), attempts: 2, sleep: noSleep,
    }),
    /\/api\/health answered HTTP 503/,
  );
});

test("rejects a deployment that is not serving all traffic yet", async () => {
  const fetchImpl = route({ dep: deployment({ percentage: 50 }) });
  await assert.rejects(
    waitForCloudflareDeploymentReady({
      accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: SITE,
      fetchImpl, attempts: 2, sleep: noSleep,
    }),
    /not serving 100% of traffic/,
  );
});

test("rejects a Worker that answers with an error after the deploy", async () => {
  const fetchImpl = route({ siteStatus: 522 });
  await assert.rejects(
    waitForCloudflareDeploymentReady({
      accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: SITE,
      fetchImpl, attempts: 2, sleep: noSleep,
    }),
    /site answered HTTP 522/,
  );
});

test("fails loudly on an API error instead of retrying a wrong credential", async () => {
  const fetchImpl = async () => jsonResponse({ success: false, errors: [{ message: "Authentication error" }] }, 403);
  await assert.rejects(
    waitForCloudflareDeploymentReady({
      accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: SITE,
      fetchImpl, sleep: noSleep,
    }),
    /HTTP 403/,
  );
});

test("requires a full 40-hex SHA and an https site URL before any request", async () => {
  const fetchImpl = async () => {
    throw new Error("no request may be made with invalid input");
  };
  await assert.rejects(
    waitForCloudflareDeploymentReady({ accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: "abc1234", siteUrl: SITE, fetchImpl }),
    /full 40-character lowercase hex commit SHA/,
  );
  await assert.rejects(
    waitForCloudflareDeploymentReady({ accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: "http://zikrmediaofficial.dpdns.org", fetchImpl }),
    /must use https/,
  );
  await assert.rejects(
    waitForCloudflareDeploymentReady({ accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: "not a url", fetchImpl }),
    /not a valid URL/,
  );
});

test("a 403 on the canonical host is reported as the zone's scripted-client rule, not as a wrong commit", async () => {
  await assert.rejects(
    waitForCloudflareDeploymentReady({
      accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: SITE,
      fetchImpl: route({ siteStatus: 403 }), attempts: 2, sleep: noSleep,
    }),
    /zone's scripted-client rule and not the Worker/,
    "a challenge from the zone must say so, because the deploy may be perfectly good",
  );
});

test("never asks the workers.dev mirror, which the host guard answers with 404", async () => {
  const calls = [];
  const inner = route();
  await waitForCloudflareDeploymentReady({
    accountId: ACCOUNT, scriptName: "zikr", apiToken: "t", expectedCommitSha: SHA, siteUrl: SITE,
    fetchImpl: async (url) => { calls.push(String(url)); return inner(url); },
    sleep: noSleep,
  });
  assert.deepEqual(
    calls.filter((url) => url.includes("workers.dev")),
    [],
    "src/lib/host-guard.ts refuses every host but the canonical one, so a workers.dev probe can only ever read 404",
  );
});
