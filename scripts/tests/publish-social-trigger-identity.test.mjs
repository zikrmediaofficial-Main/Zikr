import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Rule: the publisher identifies the workflow that woke it by its FILE, and a trigger it does not act
// on is a non-event that says so and exits 0.
//
// Measured on 2026-12-23: video worker run 51296508690 completed 09:22:45Z, publisher run 51296972818
// was created 09:22:47Z off it, and its admit-trigger step failed with "Unknown publishing trigger".
// The upstream's `name` was "cron-worker - ZIKR Autonomous AI Video Worker" - a run name, because
// generate-ai-video.yml gained a run-name template in #1960 (merged 07:41Z) - while the case compared
// against the bare workflow name. The handoff was refused, and nothing drained after a generation.
// The same input also produced a skip (#2743, 08:22:13Z) and a failure (#2748, 09:22:47Z).

const WORKFLOW = readFileSync(".github/workflows/publish-social.yml", "utf8");

// ---- 1. identity is the file, not the run's name ------------------------------------------------
assert.match(
  WORKFLOW,
  /case "\$GITHUB_EVENT_NAME:\$UPSTREAM_PATH" in/,
  "the trigger must be identified by the upstream workflow's path",
);
assert.doesNotMatch(
  WORKFLOW,
  /case "\$GITHUB_EVENT_NAME:\$UPSTREAM_NAME" in/,
  "the run's display name must not be the identity: a run-name template changes it",
);
assert.match(WORKFLOW, /UPSTREAM_PATH: \$\{\{ github\.event\.workflow_run\.path \}\}/, "the path must come from the event");
assert.match(WORKFLOW, /UPSTREAM_SHA: \$\{\{ github\.event\.workflow_run\.head_sha \}\}/, "the head sha must come from the event");

// ---- 2. nothing is admitted that the workflows: filter does not name ----------------------------
// The filter names three workflows; the case must accept exactly the files that carry those names.
const filterBlock = WORKFLOW.slice(WORKFLOW.indexOf("workflow_run:"), WORKFLOW.indexOf("workflow_dispatch:", WORKFLOW.indexOf("workflow_run:")));
const filterNames = [...filterBlock.matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((name) => name.startsWith("ZIKR "));
assert.equal(filterNames.length, 3, `the filter should name three workflows, found ${filterNames.length}`);

const workflowFiles = readdirSync(".github/workflows").filter((file) => file.endsWith(".yml"));
const pathByName = new Map();
for (const file of workflowFiles) {
  const name = readFileSync(join(".github/workflows", file), "utf8").match(/^name: *(.+)$/m)?.[1]?.trim();
  if (name) pathByName.set(name, `.github/workflows/${file}`);
}
const expectedPaths = filterNames.map((name) => {
  const path = pathByName.get(name);
  assert.ok(path, `the filter names ${name}, which no workflow file carries`);
  return path;
}).sort();

const caseBlock = WORKFLOW.slice(WORKFLOW.indexOf('case "$GITHUB_EVENT_NAME:$UPSTREAM_PATH" in'));
const caseBlockEnd = caseBlock.indexOf("\n          esac");
assert.ok(caseBlockEnd > 0, "the case statement must end");
const caseText = caseBlock.slice(0, caseBlockEnd);
const acceptedPaths = [...caseText.matchAll(/'workflow_run:(\.github\/workflows\/[^']+\.yml)'/g)].map((m) => m[1]).sort();
assert.deepEqual(acceptedPaths, expectedPaths, "the case must accept exactly the files the workflows: filter names, and nothing else");

// ---- 3. the declined case is a non-event that names what woke it --------------------------------
const declined = caseText.slice(caseText.lastIndexOf("*)"));
assert.match(declined, /echo 'allowed=false' >> "\$GITHUB_OUTPUT"/, "a declined trigger must not start the queue");
assert.match(declined, /exit 0/, "a declined trigger must not fail the run");
assert.doesNotMatch(declined, /^\s*exit 1\s*$/m, "a declined trigger must not fail the run");
assert.match(declined, /\$\{UPSTREAM_NAME:-none\}/, "the line must name the upstream run");
assert.match(declined, /\$\{UPSTREAM_PATH:-unknown path\}/, "the line must name the upstream workflow");
assert.match(declined, /\$\{UPSTREAM_SHA:-unknown sha\}/, "the line must name the upstream commit");
assert.match(declined, /::notice::/, "the line must be visible on a green run, not buried in a log");

// ---- 4. run the case block for real, with the upstream commands stubbed -------------------------
// A string test would pass on a case statement that never matches anything. This runs the shell.
function runAdmit(inputs) {
  const dir = mkdtempSync(join(tmpdir(), "admit-"));
  const output = join(dir, "out");
  writeFileSync(output, "");
  const script = [
    "set -euo pipefail",
    "gh() { printf '[]'; }",
    "node() { cat > /dev/null; printf 'allowed=true\\n'; }",
    `export GITHUB_OUTPUT=${output}`,
    ...Object.entries(inputs).map(([key, value]) => `export ${key}=${JSON.stringify(value)}`),
    caseText.replace(/^ {10}/gm, ""),
    "esac",
    'printf "reached-end\\n"',
  ].join("\n");
  const file = join(dir, "admit.sh");
  writeFileSync(file, script);
  let status = 0;
  let stdout = "";
  try {
    stdout = execFileSync("bash", [file], { encoding: "utf8" });
  } catch (error) {
    status = error.status ?? 1;
    stdout = String(error.stdout ?? "");
  }
  return { status, stdout, output: readFileSync(output, "utf8") };
}

// 4a. A person or the cron Worker dispatching the publisher is still admitted.
{
  const run = runAdmit({ GITHUB_EVENT_NAME: "workflow_dispatch", UPSTREAM_NAME: "", UPSTREAM_PATH: "", UPSTREAM_SHA: "", UPSTREAM_REPOSITORY: "", UPSTREAM_RUN_ID: "", UPSTREAM_RUN_ATTEMPT: "" });
  assert.equal(run.status, 0);
  assert.match(run.output, /allowed=true/);
}

// 4b. THE HANDOFF IS ADMITTED EVEN THOUGH ITS RUN NAME CARRIES A PREFIX. This is the regression: the
//     same event, identified by file, reaches the receipt check instead of the refusal.
{
  const run = runAdmit({
    GITHUB_EVENT_NAME: "workflow_run",
    UPSTREAM_NAME: "cron-worker - ZIKR Autonomous AI Video Worker",
    UPSTREAM_PATH: ".github/workflows/generate-ai-video.yml",
    UPSTREAM_SHA: "8b456c26f6",
    UPSTREAM_REPOSITORY: "zikrmediaofficial-Main/Zikr",
    UPSTREAM_RUN_ID: "51296508690",
    UPSTREAM_RUN_ATTEMPT: "1",
    GITHUB_REPOSITORY: "zikrmediaofficial-Main/Zikr",
  });
  assert.equal(run.status, 0);
  assert.match(run.output, /allowed=true/, "the receipt check must run for the handoff");
}

// 4c. A WORKFLOW THIS PUBLISHER DOES NOT ACT ON IS GREEN AND SAYS SO. Run 51296972818 would have
//     concluded success with a notice instead of failure with an error.
{
  const run = runAdmit({
    GITHUB_EVENT_NAME: "workflow_run",
    UPSTREAM_NAME: "ZIKR Site Health",
    UPSTREAM_PATH: ".github/workflows/site-health.yml",
    UPSTREAM_SHA: "abcdef1234",
    UPSTREAM_REPOSITORY: "zikrmediaofficial-Main/Zikr",
    UPSTREAM_RUN_ID: "1",
    UPSTREAM_RUN_ATTEMPT: "1",
  });
  assert.equal(run.status, 0, "an unrecognised trigger must not fail the run");
  assert.match(run.output, /allowed=false/, "an unrecognised trigger must not start the queue");
  assert.match(run.stdout, /Declined a publishing trigger/);
  assert.match(run.stdout, /ZIKR Site Health/, "the line names the workflow that woke it");
  assert.match(run.stdout, /site-health\.yml/, "the line names the file");
  assert.match(run.stdout, /abcdef1234/, "the line names the commit");
  assert.doesNotMatch(run.output, /allowed=true/);
}

console.log("publish-social-trigger-identity: ok");
