#!/usr/bin/env node
/**
 * A gateway that ships without its secret answers 404 "queue gateway is not configured" to every
 * write, and each caller reads that as a wrong URL. That is worse than not deploying it: the queue
 * writes stop and nothing says so. So the deploy is not done until the route has been asked, and
 * the ask has to fail on the right answer.
 *
 * This runs the step's own script with curl stubbed and asserts both directions: a configured
 * gateway (403 to a wrong header) passes, "not configured" fails, and a 200 fails too - a 200 to a
 * header that cannot match means the secret comparison is not happening at all.
 */
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const NAME = "      - name: The queue gateway answers as a configured gateway\n";
const start = workflow.indexOf(NAME);
assert.ok(start >= 0, "the workflow must carry the queue gateway check under this name");
const rest = workflow.slice(start + NAME.length);
const next = rest.search(/\n {6}- name: /);
const block = next > 0 ? rest.slice(0, next) : rest;
const runAt = block.indexOf("        run: |\n");
assert.ok(runAt >= 0, "the queue gateway check must be a shell script");
const script = block
  .slice(runAt + "        run: |\n".length)
  .split("\n")
  .map((line) => line.replace(/^ {10}/, ""))
  .join("\n");

const root = mkdtempSync(join(tmpdir(), "queue-gateway-step-"));
const bin = join(root, "bin");
mkdirSync(bin);
writeFileSync(
  join(bin, "curl"),
  `#!/usr/bin/env bash
out=""; url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    -w|-m|-H|-X|--data) shift 2 ;;
    *) url="$1"; shift ;;
  esac
done
if [[ "$url" == *"/health" ]]; then
  printf '%s' "$FAKE_HEALTH_BODY" > "$out"; printf '%s' "$FAKE_HEALTH_CODE"
else
  printf '%s' "$FAKE_POST_BODY" > "$out"; printf '%s' "$FAKE_POST_CODE"
fi
`,
);
chmodSync(join(bin, "curl"), 0o755);

function run(env) {
  return spawnSync("bash", ["-c", script], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GATEWAY_URL: "https://gateway.example.workers.dev",
      GITHUB_STEP_SUMMARY: join(root, "summary.md"),
      FAKE_HEALTH_CODE: "200",
      FAKE_HEALTH_BODY: '{"ok":true,"service":"zikr-queue-gateway"}',
      ...env,
    },
  });
}

try {
  const configured = run({ FAKE_POST_CODE: "403", FAKE_POST_BODY: '{"error":"forbidden"}' });
  assert.equal(configured.status, 0, `a configured gateway must pass:\n${configured.stdout}${configured.stderr}`);

  const unconfigured = run({ FAKE_POST_CODE: "404", FAKE_POST_BODY: '{"error":"queue gateway is not configured"}' });
  assert.equal(unconfigured.status, 1, "a gateway with no secret must fail the deploy");
  assert.match(unconfigured.stdout, /not configured/, "the failure must name what the gateway answered");

  const permissive = run({ FAKE_POST_CODE: "200", FAKE_POST_BODY: '{"ok":true}' });
  assert.equal(permissive.status, 1, "a 200 to a wrong header means the comparison is not happening");

  const missing = run({ FAKE_HEALTH_CODE: "404", FAKE_HEALTH_BODY: "not found", FAKE_POST_CODE: "403", FAKE_POST_BODY: "{}" });
  assert.equal(missing.status, 1, "a gateway that does not answer /health as itself must fail");
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log("deploy-queue-gateway-configured: ok (403 passes, not-configured fails, 200 fails, dead /health fails)");
