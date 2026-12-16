// The sweep, run end to end against a page whose numbers are known by hand.
//
// Why a fixture and not the live site: on 2026-12-15 the deploy net reported the /en/prophets
// badge at 1.49:1 and rolled back a good deploy. The element measures 7.04:1 in a real browser -
// a translucent gold badge on a dark gradient card. The number was wrong in a way nobody could
// argue with afterwards, because the record carried no surface provenance.
//
// This fixture holds both halves of the instrument's contract:
//   - a translucent badge on a dark gradient card, which measures about 7:1 and must NOT be
//     reported as failing. The sweep already handled this; the case is here so it stays handled,
//     and so the next person cannot "fix" the instrument by making gradients unmeasurable;
//   - a pale badge on paper, about 1.2:1, which must stay a failure. A guard that explains away
//     the first must not explain away the second.
//
// It needs no token and no network: the page is served from disk on an ephemeral port.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const root = "scripts/fixtures/contrast-surface";
const types = { ".html": "text/html; charset=utf-8" };
const server = createServer((req, res) => {
  const name = (req.url || "/").split("?")[0] === "/" ? "/index.html" : (req.url || "/").split("?")[0];
  try {
    const body = readFileSync(join(root, name));
    res.writeHead(200, { "content-type": types[extname(name)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const out = join(mkdtempSync(join(tmpdir(), "contrast-fixture-")), "sweep.json");

try {
  // The server lives in this process, so the sweep has to run asynchronously: a blocking spawn
  // would hold the event loop and the child's requests would never be answered.
  const run = await new Promise((resolve) => {
    const child = spawn("node", ["scripts/contrast-sweep.mjs"], {
      env: {
        ...process.env,
        SWEEP_BASE_URL: `http://127.0.0.1:${port}`,
        SWEEP_PAGES: "/index.html",
        SWEEP_JSON_OUT: out,
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    const kill = setTimeout(() => child.kill("SIGKILL"), 90000);
    child.on("close", (status) => { clearTimeout(kill); resolve({ status, stdout, stderr }); });
  });
  // The sweep writes its report last, so a missing report means it never finished: no browser, a
  // launch failure, or a crash. Say that here rather than surfacing a bare ENOENT on a temp path,
  // because the cause is the whole answer and the child's stderr is the only place it appears.
  let raw;
  try {
    raw = readFileSync(out, "utf8");
  } catch {
    throw new Error(
      "the sweep wrote no report, so the instrument could not be measured.\n" +
      "This check needs chromium: run `npx playwright install --with-deps chromium` first.\n" +
      `sweep exit ${run.status}\n--- stdout ---\n${run.stdout}\n--- stderr ---\n${run.stderr}`,
    );
  }
  const report = JSON.parse(raw);
  const page = report.pages.find((entry) => entry.path === "/index.html");
  assert.ok(page, `the fixture page was not measured:\n${run.stdout}\n${run.stderr}`);
  assert.ok(page.elements >= 5, `the fixture rendered ${page.elements} elements, too few to judge`);

  const failing = page.failing ?? [];
  const dark = failing.filter((item) => item.bg[0] < 80);
  assert.equal(dark.length, 0, `a translucent badge on a dark gradient card was reported as failing: ${JSON.stringify(dark)}`);

  const pale = failing.find((item) => item.bg[0] > 200);
  assert.ok(pale, `the pale badge on paper was not reported as failing; the guard is explaining away real defects`);
  assert.ok(pale.ratio < 4.5, `expected the pale badge below the floor, got ${pale.ratio}`);

  // Every measured element carries the surface it was judged against and how close its ink came
  // to a pixel in that box. A number without provenance cannot be argued with after the fact.
  for (const item of failing) {
    assert.equal(typeof item.inkDistance, "number", `failing element has no ink distance: ${JSON.stringify(item)}`);
    assert.equal(typeof item.surfaceCoverage, "number", `failing element has no surface coverage: ${JSON.stringify(item)}`);
    // What the element is, and the picture of the box that was measured. A verdict that names a
    // label and a colour pair cannot be told apart from a bad measurement - which is what
    // happened on 2026-12-16, when a WORSE verdict reported a colour that appears nowhere in
    // the source and two people went looking for a regression the tree could not produce.
    assert.ok(item.tag, `failing element names no tag: ${JSON.stringify(item)}`);
    assert.equal(typeof item.classes, "string", `failing element carries no class list: ${JSON.stringify(item)}`);
    assert.ok(item.crop, `failing element carries no crop of the box that was measured: ${JSON.stringify(item)}`);
    assert.ok(statSync(item.crop).size > 0, `the crop ${item.crop} is empty`);
  }
  assert.equal(page.unverifiedElements, 0, `the fixture produced ${page.unverifiedElements} unverified element(s) on a static page`);

  console.log("contrast-fixture-sweep: a gradient card measures correctly and a pale badge still fails");
} finally {
  server.closeAllConnections?.();
  server.close();
}
