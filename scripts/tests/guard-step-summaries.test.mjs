import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildErrorRateSummary,
  summarizeRequestSources,
} from "../lib/error-rate-summary.mjs";
import { appendStepSummary } from "../lib/guard-step-summary.mjs";
import { buildArabicStepSummary } from "../lib/live-chrome-summary.mjs";

const groups = [
  {
    count: 10,
    dimensions: {
      clientRequestPath: "/a",
      edgeResponseStatus: 503,
      requestSource: "edgeWorkerCacheAPI",
      clientIP: "10.0.0.1",
    },
  },
  {
    count: 20,
    dimensions: {
      clientRequestPath: "/a",
      edgeResponseStatus: 200,
      requestSource: "eyeball",
      clientIP: "203.0.113.20",
    },
  },
  {
    count: 3,
    dimensions: {
      clientRequestPath: "/a",
      edgeResponseStatus: 504,
      requestSource: "eyeball",
      clientIP: "192.0.2.10",
    },
  },
  {
    count: 4,
    dimensions: {
      clientRequestPath: "/b",
      edgeResponseStatus: 429,
      requestSource: "newSource",
      clientIP: "203.0.113.21",
    },
  },
  {
    count: 5,
    dimensions: {
      clientRequestPath: "/b",
      edgeResponseStatus: 200,
      requestSource: "eyeball",
      clientIP: "203.0.113.22",
    },
  },
];
const breakdown = summarizeRequestSources(groups, {
  isRunnerAddress: ip => ip === "192.0.2.10",
  isExcludedProbe: dimensions => dimensions.clientIP === "203.0.113.22",
});
assert.deepEqual(breakdown.sources.cache, { requests: 10, failed: 10 });
assert.deepEqual(breakdown.sources.runner, { requests: 3, failed: 3 });
assert.deepEqual(breakdown.sources.visitor, { requests: 25, failed: 0 });
assert.deepEqual(breakdown.sources.unknown, { requests: 4, failed: 4 });
assert.deepEqual(breakdown.totals, { requests: 42, failed: 17 });
assert.deepEqual(breakdown.visitor, { requests: 20, failed: 0 });
const errorSummary = buildErrorRateSummary({
  hours: 24,
  threshold: 0.02,
  minRequests: 5,
  breakdown,
  guardRows: [{ path: "/a", total: 33, failed: 13, rate: 13 / 33 }],
  runnerCoverage: "GitHub Actions CIDRs available",
});
assert.match(errorSummary, /All-source: 17\/42 failed/);
assert.match(errorSummary, /Visitor-only: 0\/20 failed/);
assert.match(errorSummary, /\| runner \| 7\.14% \| 3 \| 3 \| 100\.00% \|/);
assert.match(
  errorSummary,
  /Current guard checks \(unchanged calculation\): 1 route\(s\) over threshold/
);
assert.match(
  errorSummary,
  /Current guard breach not present in visitor-only traffic \(route counts reconcile;.*1 route\(s\)/
);
assert.match(
  errorSummary,
  /Guard\/source route counts did not reconcile for: none/
);
assert.match(
  errorSummary,
  /\| \/a \| 39\.39% \| 0\.00% \| 100\.00% \| 33 \| 20 \| 13 \|/
);
const mismatchSummary = buildErrorRateSummary({
  hours: 24,
  threshold: 0.02,
  minRequests: 5,
  breakdown,
  guardRows: [{ path: "/a", total: 32, failed: 13, rate: 13 / 32 }],
  runnerCoverage: "GitHub Actions CIDRs available",
});
assert.match(
  mismatchSummary,
  /Guard\/source route counts did not reconcile for: \/a/
);
assert.match(
  mismatchSummary,
  /Current guard breach not present in visitor-only traffic.*none/
);
assert.match(errorSummary, /All-source-only threshold breaches[\s\S]*\/a/);
assert.match(errorSummary, /Insufficient visitor sample.*\/b/);
const killSummary = buildErrorRateSummary({
  hours: 24,
  threshold: 0.02,
  minRequests: 50,
  breakdown,
  guardRows: [],
  runnerCoverage: "available (100 ranges from api.github.com/meta)",
  resourceKills: [{ path: "/quran", status: 503 }],
});
assert.match(
  killSummary,
  /Live 1102 check failed on \/quran \(live status 503\)/
);
assert.match(
  killSummary,
  /Failed guard check\(s\): none by route rate; live 1102 detected/
);
const disabledSummary = buildErrorRateSummary({
  hours: 24,
  threshold: 0,
  minRequests: 50,
  guardRows: [],
});
assert.match(disabledSummary, /threshold: disabled/);
assert.match(
  disabledSummary,
  /All-source-only threshold assessment: not applicable because ERROR_MAX_RATE is disabled/
);

const unknownRunnerSummary = buildErrorRateSummary({
  hours: 24,
  threshold: 0.02,
  minRequests: 5,
  breakdown,
  guardRows: [],
  runnerCoverage: "unknown (api.github.com/meta returned 503)",
});
assert.match(unknownRunnerSummary, /All-source: 17\/42 failed/);
assert.match(
  unknownRunnerSummary,
  /runner \| unknown \| unknown \| unknown \| unknown/
);
assert.match(unknownRunnerSummary, /may include unclassified runners/);
assert.match(unknownRunnerSummary, /visitor \/ possible runner/);
assert.match(
  unknownRunnerSummary,
  /All-source-only threshold assessment: unavailable/
);
const analyticsFailureSummary = buildErrorRateSummary({
  hours: 24,
  threshold: 0.02,
  minRequests: 5,
  analyticsFailure: "configured own-address Analytics query returned errors",
});
assert.match(
  analyticsFailureSummary,
  /Guard measurement failed: configured own-address Analytics query returned errors/
);
assert.match(analyticsFailureSummary, /Failed check: Analytics measurement/);

const liveSummary = buildArabicStepSummary(
  [
    { path: "/", status: 200, strings: ["العربية"], count: 1 },
    { path: "/kids", status: 200, strings: ["واحد", "اثنان"], count: 2 },
    { path: "/search", status: 403, strings: [], count: 0, challenged: true },
    { path: "/gateway", status: 503, strings: [], count: 0, failed: true },
    {
      path: "/offline",
      status: null,
      strings: [],
      count: 0,
      failed: true,
      measurementError: "TimeoutError",
    },
    { path: "/old", status: 302, strings: [], count: 0, redirected: true },
    { path: "/db", status: 200, strings: [], count: 0, unmeasured: true },
  ],
  {
    "/": { budget: 1 },
    "/kids": { budget: 1 },
    "/search": { budget: 0 },
    "/gateway": { budget: 0 },
    "/offline": { budget: 0 },
    "/old": { budget: 0 },
    "/db": { budget: 1 },
  }
);
assert.match(liveSummary, /Checked 7 route\(s\)/);
assert.match(liveSummary, /budget exceeded on \/kids/);
assert.match(
  liveSummary,
  /measurement unavailable on \/search, \/gateway, \/offline/
);
assert.match(liveSummary, /\| \/kids \| 1 \| 2 \| budget breach \(2 > 1\) \|/);
assert.match(liveSummary, /challenge\/error page \(HTTP 403\), not measured/);
assert.match(liveSummary, /HTTP 503, not measured/);
assert.match(liveSummary, /measurement failed: TimeoutError/);
assert.match(liveSummary, /redirect 302, not measured/);
assert.match(
  liveSummary,
  /database-backed content not measurable here \(0 strings observed\)/
);
const configFailureSummary = buildArabicStepSummary(
  [],
  {},
  { configurationFailure: "ZIKR_CI_SMOKE_TOKEN is not set" }
);
assert.match(
  configFailureSummary,
  /Failed checks: ZIKR_CI_SMOKE_TOKEN is not set/
);
const summaryDir = mkdtempSync(join(tmpdir(), "guard-step-summary-"));
const summaryPath = join(summaryDir, "step.md");
const previousSummary = process.env.GITHUB_STEP_SUMMARY;
process.env.GITHUB_STEP_SUMMARY = summaryPath;
appendStepSummary(liveSummary);
assert.equal(readFileSync(summaryPath, "utf8"), liveSummary);
if (previousSummary === undefined) delete process.env.GITHUB_STEP_SUMMARY;
else process.env.GITHUB_STEP_SUMMARY = previousSummary;
rmSync(summaryDir, { recursive: true, force: true });

console.log(
  "guard-step-summaries: source shares, route rates, budgets, and measurement failures are explicit"
);
