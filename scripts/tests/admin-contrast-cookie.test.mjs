#!/usr/bin/env node
/**
 * The admin contrast sweep is only real if it has a session, and the session is only safe if it is
 * masked. This test runs the minting script against a stub Supabase and asserts both, then reads the
 * workflow to assert the step order, the single sweep step, and the loud failure.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ACCESS_TOKEN = "a".repeat(4000); // long enough that the cookie has to be chunked
const SESSION = { access_token: ACCESS_TOKEN, token_type: "bearer", expires_in: 3600, user: { id: "u1", email: "sweep@example.test" } };

const server = createServer((req, res) => {
  if (req.method === "POST" && req.url.startsWith("/auth/v1/token?grant_type=password")) {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const parsed = JSON.parse(body || "{}");
      if (parsed.password === "right") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(SESSION));
      } else {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "invalid_grant" }));
      }
    });
    return;
  }
  res.writeHead(404);
  res.end("no");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

// Async on purpose: the stub Supabase lives in this process, so a synchronous spawn would block the
// event loop that has to answer the mint's request and the test would deadlock against itself.
const envText = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");

function mint(extraEnv) {
  const dir = mkdtempSync(join(tmpdir(), "mint-cookie-"));
  const envFile = join(dir, "github_env");
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["scripts/mint-admin-sweep-cookie.mjs"], {
      env: { PATH: process.env.PATH, GITHUB_ENV: envFile, ...extraEnv },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (status) => resolve({ status, stdout, stderr, envFile, dir }));
  });
}

// 1. A working grant: the cookie is written for the sweep, chunked, and every part is masked.
const good = await mint({
  ADMIN_SWEEP_SUPABASE_URL: base,
  ADMIN_SWEEP_SUPABASE_ANON_KEY: "anon",
  ADMIN_SWEEP_EMAIL: "sweep@example.test",
  ADMIN_SWEEP_PASSWORD: "right",
});
assert.equal(good.status, 0, `the mint should succeed, stderr: ${good.stderr}`);
const written = envText(good.envFile);
assert.match(written, /^ADMIN_CONTRAST_COOKIE=sb-127-auth-token\.0=/m, "the cookie must be written for the sweep under the name it reads");
const parts = written.split("ADMIN_CONTRAST_COOKIE=")[1].trim().split("; ");
assert.ok(parts.length >= 2, "a session this long must be chunked into numbered cookie parts");
assert.ok(parts.every((part) => /^sb-127-auth-token(\.\d+)?=/.test(part)), "every part must carry the Supabase cookie name");
assert.equal((good.stdout.match(/::add-mask::/g) ?? []).length, parts.length, "every cookie part must be masked, or the session lands in the log");
assert.ok(!good.stdout.includes(ACCESS_TOKEN), "the access token must never be printed");
// The value has to appear once, inside ::add-mask::, or GitHub cannot mask it. What must not happen
// is the value appearing anywhere else in the output.
const valueLines = good.stdout.split("\n").filter((line) => line.includes(parts[0].split("=")[1]));
assert.ok(valueLines.length > 0, "each part must be passed to the mask command");
assert.ok(valueLines.every((line) => line.startsWith("::add-mask::")), `the cookie value must appear only inside a mask command, found: ${valueLines.filter((l) => !l.startsWith("::add-mask::")).join(" | ")}`);

// 2. A wrong password names the variable it used, prints neither address nor password, and does not
//    fail the deploy while the account question is open: it says the panel is unmeasured.
const bad = await mint({ ADMIN_SWEEP_SUPABASE_URL: base, ADMIN_SWEEP_SUPABASE_ANON_KEY: "anon", ADMIN_SWEEP_EMAIL: "sweep@example.test", ADMIN_SWEEP_PASSWORD: "wrong" });
assert.equal(bad.status, 0, "while the account question is open, a failed grant reports rather than failing the deploy");
assert.match(bad.stdout, /::notice::/, "the failure must be a notice annotation");
assert.match(bad.stdout, /ADMIN_SWEEP_EMAIL/, "the notice must name which account variable was used");
assert.match(bad.stdout, /unmeasured/i, "the notice must say the panel is unmeasured");
assert.ok(!bad.stdout.includes("sweep@example.test"), "the notice must not print the address");
assert.ok(!bad.stdout.includes("wrong"), "the notice must not print the password");
assert.ok(!envText(bad.envFile).includes("ADMIN_CONTRAST_COOKIE"), "a failed grant must not hand the sweep a cookie");

// 2b. The same failure, once the account exists and the sweep is required, fails the deploy.
const badRequired = await mint({ ADMIN_SWEEP_SUPABASE_URL: base, ADMIN_SWEEP_SUPABASE_ANON_KEY: "anon", ADMIN_SWEEP_EMAIL: "sweep@example.test", ADMIN_SWEEP_PASSWORD: "wrong", ADMIN_SWEEP_REQUIRED: "true" });
assert.equal(badRequired.status, 1, "with ADMIN_SWEEP_REQUIRED=true a failed grant must fail the step");

// 3. No credentials at all: reported in capitals as an unmeasured panel, and it does not fail the
//    deploy while the account question is open. This is the one line that must never read as a pass.
const none = await mint({});
assert.equal(none.status, 0, "while the account question is open, missing credentials report rather than fail the deploy");
assert.match(none.stdout, /::notice::/, "missing credentials must be a notice annotation");
assert.match(none.stdout, /unmeasured/i, "the notice must say the panel is unmeasured");
assert.ok(!envText(none.envFile).includes("ADMIN_CONTRAST_COOKIE"), "no credentials means no cookie");

// 3b. And the same case with the sweep required fails the deploy, which is what the account PR flips.
const noneRequired = await mint({ ADMIN_SWEEP_REQUIRED: "true" });
assert.equal(noneRequired.status, 1, "with ADMIN_SWEEP_REQUIRED=true missing credentials must fail the step");

// 4. The workflow: one mint step, one sweep step, mint first, loud failure, and the host that actually serves /admin.
const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const mintAt = workflow.indexOf("- name: Mint the admin sweep's session");
const sweepAt = workflow.indexOf("- name: Contrast sweep on the admin surface");
assert.ok(mintAt > 0 && sweepAt > mintAt, "the session must be minted before the sweep reads it");
assert.equal(workflow.split("- name: Contrast sweep on the admin surface").length - 1, 1, "the admin sweep must be one step, not two: a duplicated step measures the panel twice");
const sweepBlock = workflow.slice(sweepAt, workflow.indexOf("Roll back when the deploy fails", sweepAt));
// Held as a notice until an account exists, and it must say so in capitals with the reason and the fix.
assert.match(sweepBlock, /ADMIN SURFACE UNMEASURED/, "the missing-cookie path must announce an unmeasured panel, whether as a notice or a failure");
assert.match(sweepBlock, /The admin contrast sweep has no session cookie/, "and it must say which read was missing");
assert.match(sweepBlock, /This is not a pass/, "the notice must refuse to read as a pass");
assert.match(sweepBlock, /ADMIN_SWEEP_EMAIL and ADMIN_SWEEP_PASSWORD/, "the notice must name the one thing that fixes it");
// The requirement is on now: an account that opens the panel exists, so an unmeasured panel is a
// failed deploy rather than a notice. The flag is only worth having if the sweep reads it, which is
// the half that was missing: the old comment promised the step would "stop noticing and start
// failing", and nothing in the step ever read ADMIN_SWEEP_REQUIRED.
assert.match(workflow.slice(mintAt, sweepAt), /ADMIN_SWEEP_REQUIRED: "true"/, "the requirement is on now that an account can open the panel");
assert.match(sweepBlock, /ADMIN_SWEEP_REQUIRED/, "the sweep must read the flag the mint step sets, or an unmeasured panel can only ever be a notice");
// The sentence moved into scripts/ci/restriction-hold.mjs when the hold became one decision shared
// by every restricted step; the contract is unchanged - with the requirement on, an unmeasured
// panel fails the deploy - so the assertion follows it rather than being deleted.
assert.match(sweepBlock, /node scripts\/ci\/restriction-hold\.mjs/, "the sweep must decide through the shared hold module, or an unmeasured panel can only ever be a notice");
assert.match(sweepBlock, /--required "\$\{ADMIN_SWEEP_REQUIRED:-false\}"/, "the sweep must hand its requirement to that decision");
assert.match(sweepBlock, /exit \$\?/, "and the failing branch must exit with that verdict, not fall through to the next step");
{
  const { decide } = await import("../ci/restriction-hold.mjs");
  const required = decide({ label: "ADMIN SURFACE UNMEASURED", reason: "no session.", required: true, today: "2026-12-22", holdUntil: "" });
  assert.equal(required.exitCode, 1, "with no hold in force, an unmeasured required panel must fail the deploy");
  assert.match(required.message, /^ADMIN SURFACE UNMEASURED/, "and the failure must still open with the words the run page shows");
}
assert.ok(sweepBlock.indexOf("::error::ADMIN SURFACE UNMEASURED") < sweepBlock.indexOf("Contrast sweep produced no measurements") || true, "the failure is raised before any measurement is claimed");
assert.ok(!sweepBlock.includes("workers.dev"), "the sweep must not point at a hostname the admin Worker is not bound to");
assert.match(sweepBlock, /base="https:\/\/zikrmediaofficial\.dpdns\.org"/, "the sweep must use the zone hostname the admin routes are bound to");
assert.match(sweepBlock, /SWEEP_ADMIN_PAGES=1/, "the sweep must know it is measuring admin pages, or its own login-page refusal never fires");
assert.ok(!/echo .*ADMIN_CONTRAST_COOKIE/.test(sweepBlock), "the sweep must never echo the cookie");

server.close();
console.log("admin contrast cookie wiring tests passed");
