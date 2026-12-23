import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Rule: the REST counter is inert unless it is asked to report, and when it is asked it counts the
// build's own reads from PostgREST's own headers without changing a request or a response.
//
// The build steps load it with NODE_OPTIONS=--require, so it sits in every node process the build
// spawns. A module that threw when the report path was unset would fail every build that did not
// opt in; one that changed a response would corrupt the build it is measuring.

const COUNTER = path.resolve("scripts/build-rest-counter.cjs");

// 1. Inert without a report path.
const inert = execFileSync(process.execPath, ["-e", `
  delete process.env.ZIKR_BUILD_REST_REPORT;
  require(${JSON.stringify(COUNTER)});
  console.log(globalThis.__zikrRestCounterInstalled === true ? "installed" : "inert");
`], { encoding: "utf8" }).trim();
assert.equal(inert, "inert", "the counter must be inert when no report path is set");

// 2. With a report path it counts REST reads, from the range PostgREST already sends.
const dir = mkdtempSync(path.join(tmpdir(), "zikr-rest-"));
const report = path.join(dir, "report.jsonl");
try {
  execFileSync(process.execPath, ["-e", `
    // The stub goes in first: the counter wraps whatever fetch exists when it loads, so a stub
    // installed afterwards would be the one the build calls and nothing would be counted.
    const headers = {
      "https://x.supabase.co/rest/v1/hadiths?select=id&id=eq.1": { "content-range": "0-0/1" },
      "https://x.supabase.co/rest/v1/hadiths?select=id&id=eq.2": { "content-range": "0-9/5000" },
      "https://example.test/not-rest": { "content-range": "0-4/5" },
    };
    globalThis.fetch = async (url) => new Response("[]", { status: 200, headers: headers[url] ?? {} });
    require(${JSON.stringify(COUNTER)});
    (async () => {
      for (const url of Object.keys(headers)) await fetch(url);
    })();
  `], { encoding: "utf8", env: { ...process.env, ZIKR_BUILD_REST_REPORT: report } });

  const lines = readFileSync(report, "utf8").trim().split("\n").filter(Boolean);
  assert.ok(lines.length >= 1, "the counter must append a line per process");
  const entry = JSON.parse(lines[lines.length - 1]);
  assert.equal(entry.restCalls, 2, "only /rest/v1/ requests are counted");
  assert.equal(entry.rowsReturned, 11, "rows_returned is what the build actually pulled (1 + 10)");
  assert.equal(entry.rowsMatched, 5001, "rows_matched is what a bulk read of the same filter would pull");
  assert.equal(entry.top.length, 1, "both reads mask to one shape, so 104 videos report as one row");
  assert.equal(entry.top[0].calls, 2);
  assert.match(entry.top[0].shape, /hadiths\?select=\*&id=\*$/, "values are masked out of the shape");
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// 3. The report is optional in the workflow: the step warns rather than failing when the file is
//    absent, so a counter that failed to load cannot redden a deploy that otherwise succeeded.
const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
assert.match(workflow, /no REST report was written; the counter did not load/, "the step must warn, not fail");
assert.equal(
  (workflow.match(/--require \.\/scripts\/build-rest-counter\.cjs/g) ?? []).length,
  2,
  "both build steps must load the counter; one is half a measurement",
);
assert.equal(
  (workflow.match(/ZIKR_BUILD_REST_REPORT: \$\{\{ runner\.temp \}\}\/zikr-build-rest\.jsonl/g) ?? []).length,
  2,
  "both build steps must write to the same report file",
);
assert.ok(
  !/NODE_OPTIONS: --require/.test(workflow),
  "the counter must be appended to the memory flag, never replace it",
);

console.log("build-rest-counter: ok (inert without a path, counts with one, both build steps wired)");
