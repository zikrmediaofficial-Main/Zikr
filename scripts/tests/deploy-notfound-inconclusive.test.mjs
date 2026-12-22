#!/usr/bin/env node
/**
 * The not-found check must fail on a wrong answer and stay silent on no answer.
 *
 * On 2026-12-20 the deploy of e242c718 read the Worker's "exceeded resource limits" 503 as
 * "answered something other than 404" and failed the step, for two paths that answer 404 and had
 * passed the same check against the same commit 46 minutes earlier. A check that cannot tell
 * "the site said the wrong thing" from "the site did not answer" reports the site's health under
 * the name of the page's status, and a red run then says nothing about either.
 *
 * So this runs the step's own script, with curl stubbed to answer a chosen status, and asserts both
 * directions: a 200 fails, a 404 passes, and a 5xx or no answer at all is inconclusive rather than a
 * failure. Reading the script would not tell us that; only running it does.
 */
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const NAME = "      - name: A page that does not exist is not served as a page\n";
const start = workflow.indexOf(NAME);
assert.ok(start >= 0, "the workflow must still carry the not-found step under this name");
const rest = workflow.slice(start + NAME.length);
const nextStep = rest.search(/\n {6}- name: /);
assert.ok(nextStep > 0, "the not-found step must be followed by another step");
const block = rest.slice(0, nextStep);

const runAt = block.indexOf("        run: |\n");
assert.ok(runAt >= 0, "the not-found step must still be a shell script");
const script = block
  .slice(runAt + "        run: |\n".length)
  .split("\n")
  .map((line) => line.replace(/^ {10}/, ""))
  .join("\n");

const root = mkdtempSync(join(tmpdir(), "notfound-step-"));
const bin = join(root, "bin");
mkdirSync(bin);
// The stub answers the code under test and leaves the header file the script greps.
writeFileSync(
  join(bin, "curl"),
  `#!/usr/bin/env bash\nprintf 'HTTP/2 %s\\n' "$FAKE_CODE" > /tmp/notfound.headers\nprintf '%s' "$FAKE_CODE"\n`,
);
chmodSync(join(bin, "curl"), 0o755);

function run(code) {
  return spawnSync("bash", ["-c", script], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      FAKE_CODE: code,
      GITHUB_STEP_SUMMARY: join(root, "summary.md"),
      ZIKR_CI_SMOKE_TOKEN: "stub",
    },
  });
}

try {
  const notFound = run("404");
  assert.equal(notFound.status, 0, `a 404 must pass:\n${notFound.stdout}${notFound.stderr}`);

  const served = run("200");
  assert.equal(served.status, 1, "a 200 must fail: a page that does not exist is being served as one");
  assert.match(served.stdout, /answered 200/, "the failure must say what it answered");

  const unhealthy = run("503");
  assert.equal(
    unhealthy.status,
    0,
    `a 503 is the site not answering, not the page answering wrongly:\n${unhealthy.stdout}${unhealthy.stderr}`,
  );
  assert.match(unhealthy.stdout, /did not answer/, "the step must say it could not measure, not pass silently");

  const silent = run("000");
  assert.equal(silent.status, 0, "no answer at all is inconclusive, not a failure");
  assert.match(silent.stdout, /did not answer/);
} finally {
  rmSync(root, { recursive: true, force: true });
}

// The same run also bumped the live cache version and purged the edge for a build whose deploy
// had been skipped. A cache retirement is a change to production and may only happen on the
// strength of a deploy that went out, so both steps must name the deploy's outcome.
assert.ok(
  /- name: Deploy\n\s+id: deploy\n/.test(workflow),
  "the Deploy step must carry an id, so a later step can name whether it happened",
);
for (const stepName of ["Retire the Worker page cache for this build", "Purge the edge cache"]) {
  const at = workflow.indexOf(`      - name: ${stepName}\n`);
  assert.ok(at >= 0, `${stepName} must still be a step under this name`);
  const condition = workflow.slice(at, workflow.indexOf("\n", workflow.indexOf("if:", at)));
  assert.match(
    condition,
    /steps\.deploy\.outcome == 'success'/,
    `${stepName} changes production, so it must be gated on the deploy having happened`,
  );
}

console.log("deploy-notfound-inconclusive: ok (200 fails, 404 passes, 5xx and 000 are inconclusive; the cache retirement and purge are gated on the deploy)");
