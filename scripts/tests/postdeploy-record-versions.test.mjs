import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Two invariants, both from 2026-12-16:
//   1. what the check writes to GITHUB_OUTPUT is one line, because the output file cannot carry a
//      pretty-printed object and a multi-line value failed the whole check;
//   2. a deploy run that deployed nothing is a skip with a reason, not a failure, because a failure
//      there becomes the newest failed load check and blocks the next deploy.

const dir = mkdtempSync(join(tmpdir(), "postdeploy-record-"));
const versions = {
  sha: "18d2f8428084efee3acee8ae4aa636b1f4f7da20",
  publicVersionId: "a59c7051-b644-4320-8533-cce43021a96d",
  adminVersionId: "dfecada7-3782-45a7-94c8-3e9bb9f388ac",
  recordedAt: "2026-12-16T07:06:14Z",
};

function run({ versionsFile, jobs }) {
  const out = join(dir, `out-${Math.random().toString(36).slice(2)}.txt`);
  const jobsFile = join(dir, `jobs-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(out, "");
  writeFileSync(jobsFile, JSON.stringify(jobs));
  const args = [
    "scripts/postdeploy-record-versions.mjs",
    "--jobs", jobsFile,
    "--github-output", out,
  ];
  if (versionsFile) {
    const path = join(dir, `versions-${Math.random().toString(36).slice(2)}.json`);
    writeFileSync(path, versionsFile);
    args.push("--versions", path);
  } else {
    args.push("--versions", join(dir, "absent.json"));
  }
  let status = 0;
  let output = "";
  try {
    output = execFileSync("node", args, { encoding: "utf8", stdio: "pipe" });
  } catch (error) {
    status = error.status;
    output = `${error.stdout ?? ""}${error.stderr ?? ""}`;
  }
  return { status, output, lines: readFileSync(out, "utf8").split("\n").filter(Boolean) };
}

// A deploy that recorded its pair: the expected value is one line and round-trips.
{
  const result = run({ versionsFile: JSON.stringify(versions, null, 2), jobs: { jobs: [{ name: "deploy", conclusion: "success" }] } });
  assert.equal(result.status, 0, "a run with a recorded pair must not fail");
  const expected = result.lines.filter((line) => line.startsWith("expected="));
  assert.equal(expected.length, 1, "exactly one expected line must be written");
  assert.equal(result.lines.length, 2, `the output file must carry exactly two lines, got ${result.lines.length}: ${JSON.stringify(result.lines)}`);
  let parsed;
  try {
    parsed = JSON.parse(expected[0].slice("expected=".length));
  } catch {
    assert.fail(`the expected value must be one line of JSON, wrote ${JSON.stringify(expected[0])}`);
  }
  assert.deepEqual(parsed, versions, "the value must round-trip to the recorded pair");
  assert.ok(result.lines.includes("state=pinned"), "a recorded pair must pin the check");
}

// A deploy run whose deploy job never ran: nothing to judge, so a skip and not a failure.
{
  const result = run({ versionsFile: null, jobs: { jobs: [{ name: "gate", conclusion: "skipped" }, { name: "deploy", conclusion: "skipped" }] } });
  assert.equal(result.status, 0, "a run that deployed nothing must not fail the check");
  assert.ok(result.lines.includes("state=not-deployed"), "it must say it deployed nothing");
  assert.equal(result.lines.filter((line) => line.startsWith("expected=")).length, 0, "it must not claim a target");
  assert.match(result.output, /::notice::/, "the reason must be visible in the run");
}

// A deploy run that says it deployed but left no record is still a defect.
{
  const result = run({ versionsFile: null, jobs: { jobs: [{ name: "deploy", conclusion: "success" }] } });
  assert.equal(result.status, 1, "a successful deploy with no recorded pair must fail");
  assert.match(result.output, /::error::/, "the failure must be reported as an error");
  assert.equal(result.lines.filter((line) => line.startsWith("expected=")).length, 0, "it must not invent a target");
}

// A half-recorded pair is not a target either.
{
  const partial = { ...versions, adminVersionId: "" };
  const result = run({ versionsFile: JSON.stringify(partial), jobs: { jobs: [{ name: "deploy", conclusion: "success" }] } });
  assert.equal(result.status, 1, "a pair missing a version id must fail rather than pin half a target");
}

console.log("Post-deploy record-versions check passed.");
