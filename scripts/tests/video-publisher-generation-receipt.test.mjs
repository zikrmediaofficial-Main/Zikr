import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const check = (pages) => spawnSync(process.execPath, ["scripts/ci/check-video-generation-receipt.mjs"], {
  input: JSON.stringify(pages), encoding: "utf8",
});
const jobs = (conclusion) => [{ total_count: 2, jobs: [
  { name: "caption-render-check", status: "completed", conclusion: "success" },
  { name: "generate", status: "completed", conclusion },
] }];

for (const [conclusion, allowed] of [["skipped", false], ["success", true], ["failure", false]]) {
  test(`publish admission reads generate=${conclusion} from the actual jobs receipt`, () => {
    const result = check(jobs(conclusion));
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), `allowed=${allowed}`);
  });
}

test("unread, incomplete, or ambiguous receipts fail closed", () => {
  const invalid = [[], [{ total_count: 2, jobs: [{ name: "generate", status: "completed", conclusion: "success" }] }],
    [{ total_count: 2, jobs: jobs("success")[0].jobs.map((job) => ({ ...job, name: "generate" })) }],
    [{ total_count: 1, jobs: [{ name: "not-generate", status: "completed", conclusion: "success" }] }]];
  for (const fixture of invalid) {
    const result = check(fixture);
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(result.stdout, /allowed=true/);
  }
});

test("the production publisher requires the admission output and inspects the exact upstream attempt", () => {
  const workflow = readFileSync(".github/workflows/publish-social.yml", "utf8");
  assert.match(workflow, /\n  publish:\n    needs: admit-trigger\n    if: needs\.admit-trigger\.outputs\.allowed == 'true'/);
  assert.match(workflow, /UPSTREAM_RUN_ATTEMPT: \$\{\{ github\.event\.workflow_run\.run_attempt \}\}/);
  assert.match(workflow, /runs\/\$UPSTREAM_RUN_ID\/attempts\/\$UPSTREAM_RUN_ATTEMPT\/jobs[^\n]+[\s\S]*?\| node scripts\/ci\/check-video-generation-receipt\.mjs >> "\$GITHUB_OUTPUT"/);
});
