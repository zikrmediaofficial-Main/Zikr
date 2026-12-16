import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The invariant: the commit that blocks a deploy is the newest failed load check whose rollback job
// actually ran. A run whose rollback was skipped judged nothing and rolled nothing back, so treating
// it as a rolled-back commit refuses deploys with a sentence that is not true. That happened twice on
// 2026-12-16 and blocked every deploy of main.

const A = "1111111111111111111111111111111111111111";
const B = "2222222222222222222222222222222222222222";
const C = "3333333333333333333333333333333333333333";

function run({ runs, jobs }) {
  const dir = mkdtempSync(join(tmpdir(), "known-bad-"));
  const runsFile = join(dir, "runs.json");
  writeFileSync(runsFile, JSON.stringify(runs));
  for (const [id, payload] of Object.entries(jobs)) {
    writeFileSync(join(dir, `jobs-${id}.json`), JSON.stringify(payload));
  }
  const shaFile = join(dir, "blocking-sha.txt");
  const out = join(dir, "out.txt");
  writeFileSync(out, "");
  let status = 0;
  let output = "";
  try {
    output = execFileSync("node", [
      "scripts/deploy-known-bad.mjs",
      "--runs", runsFile,
      "--jobs-dir", dir,
      "--github-output", out,
      "--sha-file", shaFile,
    ], { encoding: "utf8", stdio: "pipe" });
  } catch (error) {
    status = error.status;
    output = `${error.stdout ?? ""}${error.stderr ?? ""}`;
  }
  return { status, output, sha: execFileSync("cat", [shaFile], { encoding: "utf8" }) };
}

const rolledBack = { jobs: [{ name: "load-check", conclusion: "failure" }, { name: "rollback", conclusion: "success" }] };
const rollbackSkipped = { jobs: [{ name: "load-check", conclusion: "failure" }, { name: "rollback", conclusion: "skipped" }] };

// Newest failure rolled nothing back; an older one did. The older one is the only candidate.
{
  const result = run({
    runs: [{ databaseId: 2, headSha: B, displayTitle: `load check ${B}` }, { databaseId: 1, headSha: A, displayTitle: `load check ${A}` }],
    jobs: { 2: rollbackSkipped, 1: rolledBack },
  });
  assert.equal(result.status, 0);
  assert.equal(result.sha, A, "a skipped rollback must not block, and the run that did roll back must");
  assert.match(result.output, /::notice::/, "the skipped run must be named, not silently dropped");
}

// Every failure rolled nothing back: nothing blocks, and each one is named with its reason.
{
  const result = run({
    runs: [{ databaseId: 3, headSha: C, displayTitle: `load check ${C}` }, { databaseId: 2, headSha: B, displayTitle: `load check ${B}` }],
    jobs: { 3: rollbackSkipped, 2: rollbackSkipped },
  });
  assert.equal(result.status, 0);
  assert.equal(result.sha, "", "no rollback ran, so nothing may block a deploy");
  assert.match(result.output, /rollback skipped/, "the reason must be in the run");
}

// The newest failure did roll back: it blocks.
{
  const result = run({
    runs: [{ databaseId: 4, headSha: C, displayTitle: `load check ${C}` }, { databaseId: 1, headSha: A, displayTitle: `load check ${A}` }],
    jobs: { 4: rolledBack, 1: rolledBack },
  });
  assert.equal(result.sha, C, "the newest rolled-back failure is the one that blocks");
}

// A failure whose jobs cannot be read cannot be claimed to have rolled back.
{
  const result = run({
    runs: [{ databaseId: 5, headSha: C, displayTitle: `load check ${C}` }, { databaseId: 1, headSha: A, displayTitle: `load check ${A}` }],
    jobs: { 1: rolledBack },
  });
  assert.equal(result.sha, A, "an unreadable run must not block, and the readable one still does");
}

// A failed rollback still counts: the Workers may be split, which is worse, not better.
{
  const result = run({
    runs: [{ databaseId: 6, headSha: B, displayTitle: `load check ${B}` }],
    jobs: { 6: { jobs: [{ name: "rollback", conclusion: "failure" }] } },
  });
  assert.equal(result.sha, B, "a rollback that ran and failed must still block the commit");
}

// The sha that blocks is the one the run judged, not the one it is filed under. Run 49799173934 on
// 2026-12-16 judged 27bfb9a0 and rolled it back, but GitHub recorded its headSha as ce5254fa - a docs
// commit merged two minutes before the event fired, never deployed and never judged - and main was
// refused every deploy because of it.
{
  const result = run({
    runs: [{ databaseId: 7, headSha: A, displayTitle: `load check ${B}` }],
    jobs: { 7: rolledBack },
  });
  assert.equal(result.status, 0);
  assert.equal(result.sha, B, "the judged sha must block, not the run's own head");
  assert.doesNotMatch(result.output, /names no sha/, "a titled run says nothing about an unknown sha");
}

// A run whose title names no sha blocks nothing: the commit it judged is unknown, and substituting
// its head is how ce5254fa refused every deploy of main. Loud, and not acted on.
{
  const result = run({
    runs: [{ databaseId: 8, headSha: A, displayTitle: "load check" }],
    jobs: { 8: rolledBack },
  });
  assert.equal(result.status, 0);
  assert.equal(result.sha, "", "an unknown judged sha must block nothing, not fall back to the head");
  assert.match(result.output, /::warning::/, "it must be loud");
  assert.match(result.output, /its title names no sha, so the commit it judged is unknown/);
}

// An older run that does know still blocks, even with an unknown one ahead of it.
{
  const result = run({
    runs: [{ databaseId: 9, headSha: A, displayTitle: "load check" }, { databaseId: 10, headSha: C, displayTitle: `load check ${B}` }],
    jobs: { 9: rolledBack, 10: rolledBack },
  });
  assert.equal(result.status, 0);
  assert.equal(result.sha, B);
  assert.match(result.output, /::warning::/);
}

console.log("Deploy known-bad gate check passed.");
