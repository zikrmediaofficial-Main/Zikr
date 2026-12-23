import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

const jobs = parse(readFileSync('.github/workflows/deploy-cloudflare.yml', 'utf8')).jobs;
const deploy = jobs.deploy;
const [ordering, ...later] = deploy.steps;
assert.equal(deploy.concurrency.group, 'zikr-production-mutation');
assert.equal(deploy.concurrency['cancel-in-progress'], false);
assert.equal(ordering.id, 'ordering', 'the check must be first inside the locked job');
assert.ok(deploy.if.includes("needs.freshness.result == 'success'"));
assert.equal(deploy.outputs.ordering, '${{ steps.ordering.outputs.state }}');
assert.equal(deploy.outputs.served_at_lock, '${{ steps.ordering.outputs.served }}');

const sha = (c) => c.repeat(40);
const pinned = sha('a');
const newer = sha('b');
const earlier = sha('c');
const root = mkdtempSync(join(tmpdir(), 'deploy-production-order-'));
const file = (name) => join(root, name);
const env = {
  ...process.env,
  PATH: `${root}:${process.env.PATH}`,
  GITHUB_SHA: pinned,
  GITHUB_REPOSITORY: 'example/Zikr',
  GITHUB_REF: 'refs/tags/deploy-candidate-aaaaaaaa',
  GITHUB_RUN_ID: '100', GITHUB_RUN_ATTEMPT: '1',
  GITHUB_OUTPUT: file('outputs'), GITHUB_STEP_SUMMARY: file('summary'),
  ZIKR_CI_SMOKE_TOKEN: 'fixture-only', GH_CALLS: file('compare-calls'),
};
function stub(name, body) {
  writeFileSync(file(name), `#!/usr/bin/env bash\nset -eu\n${body}\n`);
  chmodSync(file(name), 0o755);
}
stub('curl', `
[[ " $* " == *' -fsS '* && " $* " == *'cache-control: no-cache'* && " $* " == *'x-zikr-ci-smoke: fixture-only'* ]]
[[ "\${!#}" == https://zikrmediaofficial.dpdns.org/api/health?cb=deploy-order-* ]]
[[ "$HEALTH_OK" == yes ]] || exit 22
printf '%s\\n' "$HEALTH_BODY"
`);
stub('gh', `
echo "$*" >> "$GH_CALLS"
[[ "$*" == "api repos/$GITHUB_REPOSITORY/compare/$GITHUB_SHA...$SERVED?per_page=1 --jq .status" ]]
[[ "$COMPARE_OK" == yes ]] || exit 1
printf '%s\\n' "$COMPARE_STATUS"
`);

function run(served, relation, overrides = {}) {
  for (const name of ['outputs', 'summary', 'compare-calls']) writeFileSync(file(name), '');
  const result = spawnSync('bash', ['-c', ordering.run], {
    encoding: 'utf8',
    env: { ...env, HEALTH_OK: 'yes', HEALTH_BODY: JSON.stringify({ commit: served }), SERVED: served,
      COMPARE_STATUS: relation, COMPARE_OK: 'yes', ...overrides },
  });
  return {
    ...result,
    outputs: Object.fromEntries(readFileSync(file('outputs'), 'utf8').trim().split('\n').filter(Boolean).map((line) => line.split('='))),
    compareCalls: readFileSync(file('compare-calls'), 'utf8').trim().split('\n').filter(Boolean),
  };
}

const admission = "steps.ordering.outputs.state == 'admitted'";
for (const step of later) {
  const condition = String(step.if).replace(/^\$\{\{\s*|\s*\}\}$/g, '');
  // A later step must require admission; a reference somewhere inside an OR is not a fence.
  const covered = condition === admission || (condition.startsWith(`${admission} && (`) && condition.endsWith(')')) ||
    (step.id === 'rollback' && condition.startsWith(`!cancelled() && ${admission} && steps.deploy.outcome == 'success' && (`) && condition.endsWith(')'));
  assert.ok(covered, `${step.name ?? step.uses} must require admission regardless of failure/cancellation`);
}

try {
  // The tag enters the lock queue with freshness already proved. The newer deploy then
  // completes, so the first read the tag makes inside the lock sees the strict descendant.
  const stale = run(newer, 'ahead');
  assert.equal(stale.status, 0, stale.stderr);
  assert.deepEqual(stale.outputs, { served: newer, state: 'superseded' });
  assert.match(stale.stdout, /Newer deploy already landed/);
  assert.equal(stale.compareCalls.length, 1);
  assert.notEqual(stale.outputs.state, 'admitted', 'every subsequent step is fenced, including all writes');

  const conclusion = jobs.conclusion.steps[0];
  assert.equal(conclusion.env.ORDERING, '${{ needs.deploy.outputs.ordering }}');
  const reported = spawnSync('bash', ['-c', conclusion.run], {
    encoding: 'utf8',
    env: { ...env, FRESHNESS: 'success', GATE: 'success', DEPLOY: 'success', STALE: 'false',
      BLOCKED: 'false', ORDERING: stale.outputs.state, SERVED_AT_LOCK: stale.outputs.served, SHA: pinned },
  });
  assert.equal(reported.status, 1, 'a no-write run must not trigger the success-only load check');
  const summary = readFileSync(file('summary'), 'utf8');
  assert.match(summary, /NEWER DEPLOY ALREADY LANDED.*zero production writes/);
  assert.ok(summary.includes(pinned) && summary.includes(newer));
  assert.doesNotMatch(reported.stdout, /SHIPPED:/);

  // Main can have moved past the pinned tag. The probe must not read main at all.
  const movedMain = run(earlier, 'behind', { MAIN_SHA: newer });
  assert.equal(movedMain.status, 0);
  assert.equal(movedMain.outputs.state, 'admitted');
  assert.equal(movedMain.compareCalls.length, 1);
  assert.doesNotMatch(movedMain.compareCalls[0], /main/);
  const repair = run(pinned, 'unused');
  assert.equal(repair.outputs.state, 'admitted', 'equality must allow a half-deploy repair');
  assert.equal(repair.compareCalls.length, 0);

  for (const blocked of [run('unknown', 'unused'), run(earlier, 'unused', { HEALTH_OK: 'no' }),
    run(earlier, 'behind', { COMPARE_OK: 'no' }), run(earlier, 'diverged'), run(earlier, 'identical')]) {
    assert.equal(blocked.status, 1);
    assert.equal(blocked.outputs.state, 'blocked');
    assert.match(blocked.stdout, /DEPLOY ORDER UNVERIFIED/);
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log('Deploy ordering: late older tag does zero writes, eligible tag and half-deploy repair proceed, unknown order stops.');
