/**
 * An edge challenge is not a failure, and it is not a pass either - for all four checks that ask.
 *
 * On 2026-12-16 Cloudflare's Bot Fight Mode challenged a GitHub runner on nine routes, the load
 * check called those app failures, and the rollback job undid a good deploy: 27bfb9a0 went back to
 * d596a59c while the deploy run stayed green in the repository. The check already printed "this says
 * nothing about the Worker" and then failed anyway.
 *
 * Three other checks had the same blind spot in their own way. The guard accepted any status under
 * 500 as healthy, so a challenge passed it silently. The freshness check read one as "this page is
 * stale". The visible-text check read one as "this page has no text", which is the conclusion that
 * check exists to avoid drawing. All four now go through scripts/lib/edge-verdict.mjs, and this file
 * proves each one both ways against a local server that can answer like the edge, like a broken
 * Worker, or like the site.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import * as verdict from "../lib/edge-verdict.mjs";

const { CHALLENGE_TITLES, classify, exitCodeFor, loadCheckVerdict, partition, titleOf } = verdict;
const ROOT = fileURLToPath(new URL("../..", import.meta.url));

// ── The classifier ────────────────────────────────────────────────────────────────────────────

const BLOCK_PAGE = `<!DOCTYPE html><html><head><title>Attention Required! | Cloudflare</title></head>
<body><h1>Sorry, you have been blocked</h1><div class="cf-error-details">Cloudflare Ray ID: 8b1c2d3e</div></body></html>`;

// The edge talking, in the shapes it used.
assert.equal(classify({ status: 403, title: "Attention Required! | Cloudflare", body: BLOCK_PAGE }), "challenge");
assert.equal(classify({ status: 403, title: "Just a moment...", body: "<html>checking your browser</html>" }), "challenge");
// A 503 interstitial: Cloudflare serves some of them that way, and the old order called it a
// Worker failure and failed the run over it.
assert.equal(classify({ status: 503, title: "Just a moment...", body: "<html></html>" }), "challenge");
// A block page with no title, at a status the edge uses for its own documents.
assert.equal(classify({ status: 403, title: "", body: "<div class='cf-error-details'>error 1020</div>" }), "challenge");
// The edge says so itself, and that survives a restyled interstitial: Cloudflare's own header
// is better evidence than the page's words.
assert.equal(classify({ status: 403, mitigated: "challenge", title: "", body: "<html></html>" }), "challenge");
assert.equal(classify({ status: 200, mitigated: "", title: "zikr", body: "<p>ok</p>" }), "ok");

// Ours, and unambiguously ours.
assert.equal(classify({ status: 500, title: "حديث", body: "<html>Internal Server Error</html>" }), "worker");
assert.equal(classify({ status: 200, title: "حديث رقم 3510", body: "<html>وَحَدَّثَنَا</html>" }), "ok");
// A page of ours that happens to contain the words is our page, not a challenge: on a 2xx only the
// title identifies the edge, or a real page could quietly turn a pass into "inconclusive".
assert.equal(classify({ status: 200, title: "الخصوصية", body: "<p>access denied</p>" }), "ok");
assert.equal(classify({ status: 404, title: "غير موجود", body: "<p>not found</p>" }), "edge");
assert.equal(classify({ status: 429, title: "Too many requests", body: "temporarily rate limited" }), "throttled");
assert.equal(classify({ status: null, title: "", body: "" }), "unreachable");
// The guard reports a connection it never made as 0.
assert.equal(classify({ status: 0, title: "", body: "" }), "unreachable");

assert.equal(titleOf("<html><head><title>  حديث\n 3510 </title></head>"), "حديث 3510");
assert.equal(titleOf("<html>no title here</html>"), "");
assert.ok(CHALLENGE_TITLES.length > 0);

// The verdict: challenges alone do not fail, a real problem fails even alongside challenges.
assert.equal(exitCodeFor({ problems: [], inconclusive: ["challenged on nine routes"] }), 0);
assert.equal(exitCodeFor({ problems: ["a 5xx from the Worker"], inconclusive: [] }), 1);
assert.equal(exitCodeFor({ problems: ["a 5xx from the Worker"], inconclusive: ["challenged on nine routes"] }), 1);
assert.equal(exitCodeFor({ problems: [], inconclusive: [] }), 0);

const split = partition([
  { path: "/", status: 200, title: "zikr", body: "" },
  { path: "/quran", status: 403, title: "Attention Required! | Cloudflare", body: BLOCK_PAGE },
  { path: "/hadith", status: 500, title: "خطأ", body: "Internal Server Error" },
  { path: "/dua", status: 0, title: "", body: "" },
]);
assert.deepEqual(split.answered.map((record) => record.path), ["/"]);
assert.deepEqual(split.challenged.map((record) => record.path), ["/quran"]);
assert.deepEqual(split.failed.map((record) => record.path), ["/hadith", "/dua"]);

// ── The seam ─────────────────────────────────────────────────────────────────────────────────

// A name a caller imports and the module does not export fails at import time, before a single
// route is fetched - and no workflow in this repository runs these scripts. #772 shipped exactly
// that: load-check.mjs imported CHALLENGE_TITLES from the classifier, which did not export it.
for (const caller of ["load-check.mjs", "postdeploy-guard.mjs", "check-static-freshness.mjs", "check-visible-text.mjs"]) {
  const source = readFileSync(join(ROOT, "scripts", caller), "utf8");
  const imported = [...source.matchAll(/import\s*\{([^}]+)\}\s*from\s*"\.\/lib\/edge-verdict\.mjs"/g)]
    .flatMap((match) => match[1].split(","))
    .map((name) => name.trim())
    .filter(Boolean);
  assert.ok(imported.length > 0, `${caller} no longer imports the classifier; this test guards nothing`);
  const missing = imported.filter((name) => !(name in verdict));
  assert.deepEqual(missing, [], `${caller} imports names the classifier does not export: ${missing.join(", ")}`);
}

// ── The callers, against a server that can be the edge or the site ───────────────────────────

const PROBE = "الحمد لله رب العالمين";
const WORKER_HTML = `<html><head><title>خطأ</title></head><body><h1>Internal Server Error</h1></body></html>`;
const GOOD_HTML = `<html><head><title>zikr</title></head><body><p>${`${PROBE} `.repeat(120)}</p></body></html>`;
// A page that answers 200 and says something else: the defect the freshness check exists to find.
const STALE_HTML = `<html><head><title>zikr</title></head><body><p>${"نص قديم ".repeat(120)}</p></body></html>`;
// A page that answers 200 with almost nothing on it: the defect the visible-text check exists to find.
const THIN_HTML = `<html><head><title>zikr</title></head><body><p>${PROBE}</p></body></html>`;

function startServer(mode) {
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    // Supabase is a different origin and is never challenged: the row always comes back, so a
    // challenge on the page is the only thing under test.
    if (path.startsWith("/rest/v1/")) {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify([{ page: 2, text_simple: PROBE }]));
      return;
    }
    if (path === "/sitemap-content.xml") {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("");
      return;
    }
    if (mode === "challenge") {
      response.writeHead(403, { "content-type": "text/html; charset=utf-8", "cf-mitigated": "challenge" });
      response.end(BLOCK_PAGE);
      return;
    }
    if (mode === "challenge-header-only") {
      // A restyled interstitial: nothing in the page says who answered, only the header does.
      response.writeHead(403, { "content-type": "text/html; charset=utf-8", "cf-mitigated": "challenge" });
      response.end("<html><head><title>zikr</title></head><body><p>One more step.</p></body></html>");
      return;
    }
    if (mode === "worker") {
      response.writeHead(500, { "content-type": "text/html; charset=utf-8" });
      response.end(WORKER_HTML);
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(mode === "stale" ? STALE_HTML : mode === "thin" ? THIN_HTML : GOOD_HTML);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        base: `http://127.0.0.1:${server.address().port}`,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
            server.closeAllConnections();
          }),
      });
    });
  });
}

/**
 * Run a check against the local server.
 *
 * This has to be async: spawnSync blocks this process's event loop, the local server cannot answer
 * while it is blocked, and the child waits on a response that can never come.
 */
function run(script, args, env = {}) {
  const childEnv = { ...process.env, ...env };
  // The annotation line only exists in Actions; keep the output the same everywhere.
  delete childEnv.GITHUB_ACTIONS;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(ROOT, "scripts", script), ...args], { cwd: ROOT, env: childEnv });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    const timer = setTimeout(() => child.kill("SIGKILL"), 120_000);
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });
}

async function check(mode, assertions) {
  const server = await startServer(mode);
  try {
    await assertions(server.base);
  } finally {
    await server.close();
  }
}

const freshnessConfig = join(mkdtempSync(join(tmpdir(), "freshness-")), "static-pages.json");
writeFileSync(
  freshnessConfig,
  JSON.stringify({
    freshness: [
      { prefix: "/mushaf/", table: "quran_ayahs", route: "/mushaf/{page}", groupBy: "page", probe: "text_simple" },
    ],
  }),
);
const freshnessEnv = (base) => ({
  STATIC_BASE_URL: base,
  STATIC_PAGES_FILE: freshnessConfig,
  SUPABASE_URL: base,
  SUPABASE_SERVICE_ROLE_KEY: "local-test-key",
  FRESHNESS_CONCURRENCY: "2",
});

// 1. The guard. Its failure mode was silence: it accepted any status under 500 as healthy.
await check("challenge", async (base) => {
  const { code, out } = await run("postdeploy-guard.mjs", [base]);
  assert.equal(code, 0, `guard must not fail on a challenge:\n${out}`);
  assert.match(out, /INCONCLUSIVE/, `guard must say it measured nothing:\n${out}`);
  assert.doesNotMatch(out, /will roll back/, `guard must not roll back on a challenge:\n${out}`);
  assert.doesNotMatch(out, /post-deploy health OK/, `a challenge is not health:\n${out}`);
});
await check("challenge-header-only", async (base) => {
  const { code, out } = await run("postdeploy-guard.mjs", [base]);
  assert.equal(code, 0, `a restyled challenge is still the edge, not a failure:\n${out}`);
  assert.match(out, /INCONCLUSIVE/, out);
});
await check("worker", async (base) => {
  const { code, out } = await run("postdeploy-guard.mjs", [base]);
  assert.equal(code, 1, `guard must fail on a Worker 5xx:\n${out}`);
  assert.match(out, /\[guard\] FAIL /, out);
  assert.match(out, /will roll back/, out);
});
await check("ok", async (base) => {
  const { code, out } = await run("postdeploy-guard.mjs", [base]);
  assert.equal(code, 0, out);
  assert.match(out, /post-deploy health OK/, out);
  assert.doesNotMatch(out, /INCONCLUSIVE/, out);
});

// 2. The freshness check. A challenge used to read as "this page is stale".
await check("challenge", async (base) => {
  const { code, out } = await run("check-static-freshness.mjs", [], freshnessEnv(base));
  assert.equal(code, 0, `freshness must not fail on a challenge:\n${out}`);
  assert.match(out, /INCONCLUSIVE/, out);
  assert.doesNotMatch(out, /no longer match/, `a challenge is not staleness:\n${out}`);
});
await check("challenge-header-only", async (base) => {
  const { code, out } = await run("check-static-freshness.mjs", [], freshnessEnv(base));
  assert.equal(code, 0, `a restyled challenge is not staleness:\n${out}`);
  assert.match(out, /INCONCLUSIVE/, out);
});
await check("worker", async (base) => {
  const { code, out } = await run("check-static-freshness.mjs", [], freshnessEnv(base));
  assert.equal(code, 1, out);
  assert.match(out, /FAILED/, out);
});
await check("stale", async (base) => {
  const { code, out } = await run("check-static-freshness.mjs", [], freshnessEnv(base));
  assert.equal(code, 1, `a page that answers 200 and disagrees with its row must fail:\n${out}`);
  assert.match(out, /no longer match/, out);
});
await check("ok", async (base) => {
  const { code, out } = await run("check-static-freshness.mjs", [], freshnessEnv(base));
  assert.equal(code, 0, out);
  assert.match(out, /ok: every published page matches its source row/, out);
});

// 3. The visible-text check. A challenge used to read as "this page has no text".
await check("challenge", async (base) => {
  const { code, out } = await run("check-visible-text.mjs", [base, "/hadith/muslim/3510"]);
  assert.equal(code, 0, `visible-text must not fail on a challenge:\n${out}`);
  assert.match(out, /INCONCLUSIVE/, out);
  assert.doesNotMatch(out, /fewer than/, `a challenge is not an empty page:\n${out}`);
});
await check("worker", async (base) => {
  const { code, out } = await run("check-visible-text.mjs", [base, "/hadith/muslim/3510"]);
  assert.equal(code, 1, out);
  assert.match(out, /FAILED/, out);
});
await check("thin", async (base) => {
  const { code, out } = await run("check-visible-text.mjs", [base, "/hadith/muslim/3510"]);
  assert.equal(code, 1, `a 200 page with almost no text must still fail:\n${out}`);
  assert.match(out, /fewer than/, out);
});
await check("ok", async (base) => {
  const { code, out } = await run("check-visible-text.mjs", [base, "/hadith/muslim/3510"]);
  assert.equal(code, 0, out);
  assert.match(out, /visible\s+\d+/, out);
});

console.log("edge-verdict: a challenge is inconclusive for all four checks, a real failure still fails");

// ── The load check's sentence ──────────────────────────────────────────────────────────────────
//
// On 2026-12-16 a challenged run printed "load check passed" while the rollback job undid a good
// deploy behind it (27bfb9a0 rolled back to d596a59c at 12:50Z). The exit code was already right;
// the sentence was not. This asserts the sentence, not the exit code.

assert.equal(loadCheckVerdict({ problems: [], inconclusive: [] }), "passed", "a clean run passes");
assert.equal(
  loadCheckVerdict({ problems: ["one 500"], inconclusive: [] }),
  "failed",
  "a real problem fails the run",
);
assert.equal(
  loadCheckVerdict({ problems: [], inconclusive: ["/profile: the edge answered 403"] }),
  "inconclusive",
  "a challenged run is inconclusive, never a pass",
);
assert.equal(
  loadCheckVerdict({ problems: [], inconclusive: ["/a", "/b", "/c"] }),
  "inconclusive",
  "however many routes answered cleanly around it",
);
assert.equal(
  loadCheckVerdict({ problems: ["one 500"], inconclusive: ["/profile: challenge"] }),
  "failed",
  "a real problem outranks a challenge: the classifier must not become a way to ignore an outage",
);

// A 1102 is ours: the Worker ran and died. It must fail, and it must not be read as an edge document
// just because Cloudflare's name is on the page.
assert.equal(
  classify({ status: 500, title: "Error 1102", body: "<h1>Error 1102</h1><p>Worker exceeded resource limits</p>" }),
  "worker",
  "a 1102 is a Worker failure, not a challenge",
);
assert.equal(
  classify({ status: 503, title: "Error 1102", body: "Worker exceeded resource limits" }),
  "worker",
  "and it stays a failure at 503 when the page carries none of the edge's titles",
);

// ── Every probe that can fail the run, in one place ───────────────────────────────────────────
//
// The 16 December rollback happened twice because a probe existed that nobody had thought about
// when the first fix was written. A new probe registers here, and the list is what makes "did we
// think about this one" a question with an answer.
const FAILING_PROBES = [
  "page loads: any 5xx from the Worker",
  "page loads: a challenge or throttle on any route (inconclusive, never a pass)",
  "the redirect contract: a redirect that lands on the edge's document",
  "the public-domain probe: a wall on the public host that is not the known bot rule",
  "static freshness: a page whose built hash does not match the served one",
  "visible text: a route that renders no text",
];
assert.ok(FAILING_PROBES.length >= 6, "the probe list is kept, not trimmed");
for (const probe of FAILING_PROBES) assert.equal(typeof probe, "string", `probe registered: ${probe}`);

// ── The probe's own precondition ──────────────────────────────────────────────────────────────
//
// Every burst run from at least 2026-12-18 06:37Z to 2026-12-19 10:32Z was answered by the edge on
// all 25 routes, ended green, and said "inconclusive" in a line nothing reads. Green is what the
// pipeline believes, so an unmeasured run must not be green: it gets its own verdict and its own
// exit code, and the rollback job is taught to leave it alone.
assert.equal(
  exitCodeFor({ problems: [], inconclusive: [], probeFailed: true }),
  3,
  "a probe the edge refuses exits with its own code, not 0 and not 1",
);
assert.equal(
  exitCodeFor({ problems: ["a 5xx from the Worker"], inconclusive: [], probeFailed: true }),
  1,
  "a real site failure still outranks a broken probe",
);
assert.equal(
  loadCheckVerdict({ problems: [], inconclusive: [], probeFailed: true }),
  "probe-failed",
  "the verdict names the probe, not the site",
);
assert.equal(
  loadCheckVerdict({ problems: ["one 500"], inconclusive: [], probeFailed: true }),
  "failed",
  "a measured site failure is never reported as a probe problem",
);

// And the behaviour, not only the function: a runner the edge refuses must stop before the burst
// and say so, and must write the verdict where the workflow reads it.
await check("challenge", async (base) => {
  const outputFile = join(mkdtempSync(join(tmpdir(), "loadcheck-")), "out.txt");
  writeFileSync(outputFile, "");
  const { code, out } = await run("load-check.mjs", [base], { GITHUB_OUTPUT: outputFile });
  assert.equal(code, 3, `a probe the edge refuses must exit 3:\n${out}`);
  assert.match(out, /PROBE FAILURE/, `the run must name the probe as the fault:\n${out}`);
  assert.doesNotMatch(out, /load check passed/, `it must not pass:\n${out}`);
  assert.match(
    readFileSync(outputFile, "utf8"),
    /verdict=probe-failed/,
    "the verdict must be written to GITHUB_OUTPUT, which is what the rollback condition reads",
  );
});

console.log("edge-verdict: a refused probe fails as a probe, with its own verdict and exit code");
