// The asset proof runs against the public host inside the deploy job, so it shares the lane's
// concurrency group with every other deploy. On 2026-12-12 it held that group for seven
// minutes with every request refused: eight concurrent fetches, three attempts each, five
// seconds apart, over the whole admin asset set. Five deploy runs queued behind it and none
// of them reached their health check, contrast net or load check.
//
// These are the properties that keep it from holding the lane again, measured by running the
// script against a local server rather than by reading its source:
//   - a refusal from the edge (403/429) stops the check instead of retrying every asset;
//   - a 404 is reported, not retried, because it is the answer the check exists to catch;
//   - a 5xx is retried, because that is what retrying is for;
//   - requests are paced, so the run does not spend the per-IP budget in one burst;
//   - an empty CI token fails before any request, so a missing token is never reported as
//     missing assets.

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { spawn } from "node:child_process";

const SCRIPT = "scripts/verify-admin-assets-served.mjs";

function makeAdminDir(count) {
  const dir = mkdtempSync(join(tmpdir(), "admin-assets-"));
  mkdirSync(join(dir, "chunks"), { recursive: true });
  for (let i = 0; i < count; i += 1) {
    writeFileSync(join(dir, "chunks", `c${i}.js`), `console.log(${i});\n`);
  }
  return dir;
}

async function withServer(handler, run) {
  const hits = [];
  const server = createServer((req, res) => {
    hits.push({ url: req.url, at: Date.now(), token: req.headers["x-zikr-ci-smoke"] ?? null });
    handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    return await run(`http://127.0.0.1:${port}`, hits);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function runScript(args, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      // The script only annotates our own host. The test watches the header on 127.0.0.1, so
      // it opts the loopback address in for the duration of the child.
      env: { ...process.env, ZIKR_CI_HEADER_HOSTS: "127.0.0.1", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const started = Date.now();
    child.on("close", (code) => resolve({ code, out, err, ms: Date.now() - started }));
  });
}

const adminDir = makeAdminDir(9);

// 1. Everything is served: passes, and every asset was asked for exactly once.
{
  const result = await withServer(
    (req, res) => {
      res.writeHead(200, { "content-type": "application/javascript" });
      res.end("ok");
    },
    async (base, hits) => {
      const run = await runScript(["--admin-dir", adminDir, "--base", base], {
        ZIKR_CI_SMOKE_TOKEN: "test-token",
      });
      return { run, hits: [...hits] };
    },
  );
  assert.equal(result.run.code, 0, `a fully served asset set must pass:\n${result.run.out}\n${result.run.err}`);
  assert.equal(result.hits.length, 9, "each asset is asked for once");
  assert.ok(
    result.hits.every((hit) => hit.token === "test-token"),
    "every request carries the CI header, so the edge can tell this check from a scripted client",
  );
  const gaps = result.hits.slice(1).map((hit, i) => hit.at - result.hits[i].at);
  const meanGap = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
  assert.ok(meanGap >= 20, `requests are paced, not burst: mean gap ${meanGap.toFixed(0)}ms`);
}

// 2. The edge refuses: the check stops instead of walking the whole set, and says why.
{
  const result = await withServer(
    (req, res) => {
      res.writeHead(403, { "content-type": "text/plain" });
      res.end("blocked");
    },
    async (base, hits) => {
      const run = await runScript(["--admin-dir", adminDir, "--base", base], {
        ZIKR_CI_SMOKE_TOKEN: "test-token",
      });
      return { run, hits: [...hits] };
    },
  );
  assert.equal(result.run.code, 1, "a refused asset set fails the check");
  assert.ok(
    result.hits.length <= 6,
    `a refusal stops the walk rather than retrying every asset, got ${result.hits.length} requests`,
  );
  assert.match(result.run.err, /the edge answered 403/, "the message names the edge, not the assets");
  assert.match(result.run.err, /x-zikr-ci-smoke/, "the message names the header it was carrying");
  assert.ok(result.run.ms < 20000, `a refusal must not hold the lane: ${result.run.ms}ms`);
}

// 3. A 404 is the answer the check exists to catch: reported once, not retried.
{
  const result = await withServer(
    (req, res) => {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("missing");
    },
    async (base, hits) => {
      const run = await runScript(["--admin-dir", adminDir, "--base", base], {
        ZIKR_CI_SMOKE_TOKEN: "test-token",
      });
      return { run, hits: [...hits] };
    },
  );
  assert.equal(result.run.code, 1, "a missing asset fails the check");
  assert.equal(result.hits.length, 9, "a 404 is asked once per asset, not three times");
  assert.match(result.run.err, /HTTP 404/, "the failure carries the status");
}

// 4. A 5xx is retried: three attempts, then reported.
{
  const result = await withServer(
    (req, res) => {
      res.writeHead(503, { "content-type": "text/plain" });
      res.end("unavailable");
    },
    async (base, hits) => {
      const run = await runScript(["--admin-dir", adminDir, "--base", base], {
        ZIKR_CI_SMOKE_TOKEN: "test-token",
      });
      return { run, hits: [...hits] };
    },
  );
  assert.equal(result.run.code, 1, "a server error fails the check");
  assert.equal(result.hits.length, 27, "a 5xx is retried three times per asset");
}

// 5. Without the CI token nothing is asked, because every answer would be a refusal.
{
  const result = await withServer(
    (req, res) => {
      res.writeHead(200);
      res.end("ok");
    },
    async (base, hits) => {
      const run = await runScript(["--admin-dir", adminDir, "--base", base], {
        ZIKR_CI_SMOKE_TOKEN: "",
      });
      return { run, hits: [...hits] };
    },
  );
  assert.equal(result.run.code, 2, "an empty token is its own failure, not a missing asset");
  assert.equal(result.hits.length, 0, "no request is made without the header");
  assert.match(result.run.err, /ZIKR_CI_SMOKE_TOKEN/, "the message names the missing token");
}

rmSync(adminDir, { recursive: true, force: true });

// 6. The step itself cannot hold the lane: it carries a timeout, and it passes the token in.
{
  const { readFileSync } = await import("node:fs");
  const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
  const step = workflow.split("\n      - name: ").find((chunk) => chunk.startsWith("Prove every admin client asset"));
  assert.ok(step, "the proof step is still in the deploy workflow");
  assert.match(step, /timeout-minutes: \d+/, "the proof step carries a timeout so it cannot hold the concurrency group");
  // From `secrets`, not `vars`: a var is not masked in run logs, which is how this token
  // reached a public log at 12:08:56Z on 2026-12-13 and had to be rotated. The rule the test
  // is protecting is unchanged - the proof step names the token it needs rather than
  // inheriting it from the job - and the source is named so it cannot drift back silently.
  assert.match(
    step,
    /ZIKR_CI_SMOKE_TOKEN: \$\{\{ secrets\.ZIKR_CI_SMOKE_TOKEN \}\}/,
    "the proof step names the token it needs instead of inheriting it silently, from secrets so it is masked",
  );
}

console.log("admin-assets-served-pacing: the asset proof paces, fails fast and cannot hold the deploy lane");
