import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";
import { parse } from "yaml";

const source = readFileSync("scripts/verify-supabase-production.mjs", "utf8");
const ordinaryProbe = source.slice(source.indexOf("async function runCheck"), source.indexOf("let failed = false"));
const adminStart = source.indexOf("async function runAdminSchemaContractCheck");
assert.ok(adminStart >= 0, "the production health check must include the optional admin schema probe");
const adminProbe = source.slice(adminStart);

assert.match(source, /const timeoutMs = 15000/, "all production health checks must use the same bounded timeout");
assert.match(ordinaryProbe, /signal: controller\\.signal/);
assert.match(ordinaryProbe, /clearTimeout\\(timeout\\)/);

assert.match(adminProbe, /const controller = new AbortController\\(\\)/,
  "the service-role schema probe must use an abort controller");
assert.match(adminProbe, /setTimeout\\(\\(\\) => controller\\.abort\\(\\), timeoutMs\\)/,
  "the service-role schema probe must use the bounded health-check timeout");
assert.match(adminProbe, /signal: controller\\.signal/,
  "the service-role schema probe must pass the timeout signal to fetch");
assert.match(adminProbe, /redirect: "error"/,
  "the service-role schema probe must not treat a followed redirect as a successful schema response");
assert.match(adminProbe, /finally \\{\\s*clearTimeout\\(timeout\\);\\s*\\}/,
  "the service-role schema probe must always clear its timeout");
assert.match(adminProbe, /admin_rate_limits\\?select=actor_id&limit=0/,
  "the production schema probe must remain a zero-row, read-only query");
assert.ok(adminProbe.includes("site_audio_upload_intents?select=storage_path&limit=0"),
  "the production probe must use the table's canonical storage_path primary key");
assert.doesNotMatch(adminProbe, /site_audio_upload_intents\\\\?select=id(?:&|")/,
  "the production probe must not assume site_audio_upload_intents has an id column");
for (const path of [
  "site_audio_upload_intents?select=storage_path&limit=0",
  "background_reminder_preferences?select=timezone&limit=0",
  "youtube_sync_state?select=playlists&limit=0",
  "social_publish_queue?select=target_platforms&limit=0",
]) {
  assert.ok(adminProbe.includes(path), "the production gate must verify " + path);
}
assert.match(adminProbe, /redirect: "error"/, "all new admin schema probes must reject redirects");
assert.doesNotMatch(adminProbe, /method:\\s*["'](?:POST|PATCH|DELETE)["']/i,
  "the production health check must not mutate rate-limit rows");

const workflowText = readFileSync(".github/workflows/supabase-production-health.yml", "utf8");
const workflow = parse(workflowText);
const { health: healthJob, beat: beatJob, content: contentJob } = workflow.jobs ?? {};
assert.ok(healthJob && beatJob && contentJob,
  "the production health workflow must retain separate health, heartbeat and content jobs");
assert.equal(healthJob.if, "github.event_name != 'workflow_run'",
  "a content publish must not launch the redundant Supabase REST health probe");
assert.equal(beatJob.if, "always() && github.event_name != 'workflow_run'",
  "a skipped publish-triggered health probe must not create a heartbeat commit");
assert.equal(contentJob.if, [
  "github.event_name == 'workflow_run' ||",
  "github.event_name == 'workflow_dispatch' ||",
  "github.event_name == 'push' ||",
  "github.event.schedule == '37 3 * * *' ||",
  "github.event.schedule == '52 4 * * 1'",
].join("\\n"),
"published-content integrity checks must continue to run after a content publish");

const englishCheck = contentJob.steps.find((step) => step.name === "Published articles without an English body");
assert.ok(englishCheck && typeof englishCheck.run === "string",
  "the published English-body integrity step must remain executable");
const sandbox = mkdtempSync(join(tmpdir(), "zikr-published-content-contract-"));
try {
  const bin = join(sandbox, "bin");
  const summaryPath = join(sandbox, "summary.md");
  const ghLogPath = join(sandbox, "gh-calls.log");
  const englishStepPath = join(sandbox, "english-check.sh");
  const fakeNode = join(bin, "node");
  const fakeGh = join(bin, "gh");
  const env = {
    ...process.env,
    PATH: [bin, process.env.PATH ?? ""].join(delimiter),
    SUPABASE_SERVICE_ROLE_KEY: "contract-test-key",
    GH_TOKEN: "contract-test-token",
    GH_REPO: "example/Zikr",
    GITHUB_STEP_SUMMARY: summaryPath,
    GITHUB_TEST_GH_LOG: ghLogPath,
  };
  const { mkdirSync } = await import("node:fs");
  mkdirSync(bin, { recursive: true });
  writeFileSync(fakeNode, "#!/bin/sh\\nprintf '%s\\n' 'simulated Supabase catalogue refusal' >&2\\nexit 2\\n");
  writeFileSync(fakeGh, "#!/bin/sh\\nprintf '%s\\n' \"$*\" >> \"$GITHUB_TEST_GH_LOG\"\\n");
  chmodSync(fakeNode, 0o755);
  chmodSync(fakeGh, 0o755);
  writeFileSync(englishStepPath, englishCheck.run);
  const run = spawnSync("bash", ["-euo", "pipefail", englishStepPath], {
    cwd: process.cwd(),
    env,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, "an unavailable published catalogue must be reported without failing the workflow step");
  assert.equal(readFileSync(summaryPath, "utf8"), [
    "### Published articles without an English body: NOT CHECKED",
    "",
    "Supabase did not return a verifiable published catalogue. Existing findings are left untouched.",
    "simulated Supabase catalogue refusal",
    "",
  ].join("\\n"), "an unavailable catalogue must produce an explicit NOT CHECKED summary");
  assert.equal(readFileSync(ghLogPath, "utf8"), "",
    "an unavailable catalogue must not close or modify an existing translation issue");
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}

console.log("Production Supabase schema and published-content workflow contracts passed.");
