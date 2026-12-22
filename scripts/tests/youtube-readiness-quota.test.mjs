#!/usr/bin/env node
/**
 * A spent YouTube quota is not a dead credential.
 *
 * On 2026-12-20 the publisher's readiness probe minted an access token and then read a quota
 * refusal from Google; the failing step printed "The YouTube credential could not obtain an
 * access token" and the next run, four minutes later, minted a token and read the channel. The
 * instrument reported its own limitation as the world's answer, and that cost a night.
 *
 * These assertions pin the distinction: a 403 on allowance is provider_quota_exceeded, every
 * other refusal stays authenticated_call_failed, and the status the failing step reads is a
 * number rather than Google's sentence.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { classifyProbeFailure, readinessEnvLines } from "../jobs/youtube-readiness.mjs";

const QUOTA_MESSAGE =
  'The request cannot be completed because you have exceeded your <a href="/youtube/data/getting-started#quota">quota</a>.';

test("a 403 with Google's quotaExceeded reason is the project's allowance, not the credential", () => {
  const verdict = classifyProbeFailure(403, {
    error: { code: 403, message: QUOTA_MESSAGE, errors: [{ reason: "quotaExceeded", domain: "youtube.quota" }] },
  });
  assert.equal(verdict.reason, "provider_quota_exceeded");
  assert.equal(verdict.status, 403);
  assert.equal(verdict.quotaReason, "quotaExceeded");
});

test("a 403 that only carries the quota sentence is still the allowance", () => {
  const verdict = classifyProbeFailure(403, { error: { code: 403, message: QUOTA_MESSAGE } });
  assert.equal(verdict.reason, "provider_quota_exceeded");
  assert.equal(verdict.status, 403);
});

test("a 403 that is not about allowance stays a call failure", () => {
  const verdict = classifyProbeFailure(403, {
    error: { code: 403, message: "The request is not properly authorized.", errors: [{ reason: "forbidden" }] },
  });
  assert.equal(verdict.reason, "authenticated_call_failed");
  assert.equal(verdict.status, 403);
  assert.equal(verdict.quotaReason, "");
});

test("a server error is a call failure and keeps its status", () => {
  const verdict = classifyProbeFailure(500, {});
  assert.equal(verdict.reason, "authenticated_call_failed");
  assert.equal(verdict.status, 500);
  assert.equal(verdict.googleError, "HTTP 500");
});

test("the status the failing step reads is a number, and Google's sentence travels in the detail", () => {
  const lines = readinessEnvLines({
    ready: false,
    reason: "authenticated_call_failed",
    status: 403,
    googleError: QUOTA_MESSAGE,
  });
  assert.ok(lines.includes("YOUTUBE_READINESS_REASON=authenticated_call_failed"));
  assert.ok(lines.includes("YOUTUBE_READINESS_STATUS=403"));
  assert.ok(lines.some((line) => line.startsWith("YOUTUBE_READINESS_DETAIL=") && line.includes("exceeded your")));
  assert.ok(!lines.some((line) => line.startsWith("YOUTUBE_READINESS_STATUS=") && line.includes("exceeded your")));
});

test("a payload with no status reports none rather than falling back to the message", () => {
  const lines = readinessEnvLines({ ready: false, reason: "unexpected_error", message: "fetch failed" });
  assert.ok(lines.includes("YOUTUBE_READINESS_STATUS=none"));
  assert.ok(lines.some((line) => line === "YOUTUBE_READINESS_DETAIL=fetch failed"));
});

test("the failing step has its own sentence for a spent quota and does not send anyone to connect", () => {
  const workflow = readFileSync(new URL("../../.github/workflows/publish-social.yml", import.meta.url), "utf8");
  const start = workflow.indexOf("provider_quota_exceeded)");
  assert.ok(start > -1, "the failing step must branch on provider_quota_exceeded");
  const branch = workflow.slice(start, workflow.indexOf(";;", start));
  assert.ok(branch.includes("HTTP $status"), "the quota sentence must carry the measured status");
  assert.ok(!branch.includes("/admin/social/youtube/connect"), "a spent quota must not send the owner to re-authorise");
});
