// The warmer's report must not collapse "the cache could not be asked" into "this page is
// uncacheable by design".
//
// Measured on 2026-12-19: the zone logged the Worker's own cache-read subrequest as
// edgeWorkerCacheAPI 504 at a steady 40-45% of all cache reads, and the Worker's catch made that
// indistinguishable from a miss - the page rendered either way and the response said "miss".
// A warmer reading only the header would have called every one of those routes uncacheable and
// sent someone looking for a page that renders on every request by design, which is the opposite
// of the truth: those are pages that WOULD have been served from cache.
//
// So this runs the warmer itself against a stub origin that answers all four ways and reads the
// report it prints. No Worker runtime and no network: the classification is what is under test.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The stub origin lives in this process, so the warmer has to run asynchronously: spawnSync blocks
// the event loop and the stub would never answer a single request.
function runAsync(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`the warmer did not finish within 30s; stdout so far: ${stdout}`));
    }, 30_000);
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

const server = createServer((req, res) => {
  const path = req.url.split("?")[0];
  if (path === "/hit") {
    res.writeHead(200, { "content-type": "text/html", "x-zikr-cache": "hit" });
    res.end("<html>hit</html>");
    return;
  }
  if (path === "/miss") {
    res.writeHead(200, { "content-type": "text/html", "x-zikr-cache": "miss" });
    res.end("<html>miss</html>");
    return;
  }
  if (path === "/error") {
    // A 200 with the third state: the page rendered because the cache read failed.
    res.writeHead(200, { "content-type": "text/html", "x-zikr-cache": "error" });
    res.end("<html>rendered after a failed cache read</html>");
    return;
  }
  if (path === "/dead") {
    res.writeHead(500, { "content-type": "text/html" });
    res.end("error code: 1102");
    return;
  }
  res.writeHead(404).end();
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

try {
  const dir = mkdtempSync(join(tmpdir(), "warm-split-"));
  const routesFile = join(dir, "routes.txt");
  const jsonOut = join(dir, "out.json");
  writeFileSync(routesFile, "/hit\n/miss\n/error\n/dead\n");

  const run = await runAsync(process.execPath, [
    "scripts/ci/warm-public-routes.mjs",
    "--base", base,
    "--routes-file", routesFile,
    "--concurrency", "1",
    "--attempts", "1",
    "--gap-ms", "0",
    "--json", jsonOut,
  ]);

  assert.equal(run.status, 0, `the warmer must exit 0 on a reachable origin: ${run.stderr}`);
  const report = run.stdout;

  // The split, which is the whole point: three different facts, three different numbers.
  assert.match(
    report,
    /worker cache on the last request: 1 hit, 1 miss, 1 error/,
    "the report must count hit, miss and error separately",
  );

  // And the outcomes must be distinct: an error is not an uncacheable page.
  assert.match(report, /1 answered 200 but the cache read failed/, "a failed read must be its own line");
  assert.match(report, /1 answered 200 but never cache \(renders every request by design\)/, "a genuine miss is still uncacheable");
  assert.match(report, /1 still dead \(1102 or 5xx\)/, "a 1102 is still dead");

  // The hit denominator counts hits only. It used to be "everything that is not dead and not
  // uncacheable", which silently counted redirects and failed reads as cache hits.
  assert.match(report, /after: {2}1\/4 answered 200 with a cache hit/, "the hit count is hits, not a remainder");

  const json = JSON.parse(readFileSync(jsonOut, "utf8"));
  const outcomeOf = (path) => json.results.find((row) => row.path === path).outcome;
  assert.equal(outcomeOf("/hit"), "warm");
  assert.equal(outcomeOf("/miss"), "uncacheable");
  assert.equal(outcomeOf("/error"), "cache-error");
  assert.equal(outcomeOf("/dead"), "dead");

  console.log("warm-public-routes: hit, miss, error and dead are four outcomes, and the hit count is not a remainder");
} finally {
  server.close();
}
