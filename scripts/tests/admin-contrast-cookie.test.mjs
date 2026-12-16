#!/usr/bin/env node
/**
 * The admin contrast sweep is only real if it has a session, and the session is only safe if it is
 * masked. This test runs the minting script against a stub Supabase and asserts both, then reads the
 * workflow to assert the step order, the single sweep step, and the loud failure.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, mkdtempSync, readFileSync as read } from "node:fs";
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
const written = readFileSync(good.envFile, "utf8");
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

// 2. A wrong password fails loudly and names the variable, not the address.
const bad = await mint({ ADMIN_SWEEP_SUPABASE_URL: base, ADMIN_SWEEP_SUPABASE_ANON_KEY: "anon", ADMIN_SWEEP_EMAIL: "sweep@example.test", ADMIN_SWEEP_PASSWORD: "wrong" });
assert.equal(bad.status, 1, "a failed grant must fail the step");
assert.match(bad.stderr, /::error::/, "the failure must be an error annotation, not a note");
assert.match(bad.stderr, /ADMIN_SWEEP_EMAIL/, "the failure must name which account variable was used");
assert.ok(!bad.stderr.includes("sweep@example.test"), "the failure must not print the address");
assert.ok(!bad.stderr.includes("wrong"), "the failure must not print the password");

// 3. No credentials at all: fails loudly rather than letting the sweep report an unmeasured panel as clean.
const none = await mint({});
assert.equal(none.status, 1, "missing credentials must fail the step");
assert.match(none.stderr, /::error::/, "missing credentials must be an error annotation");
assert.match(none.stderr, /unmeasured/, "the message must say what the consequence is");

// 4. The workflow: one mint step, one sweep step, mint first, loud failure, and the host that actually serves /admin.
const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const mintAt = workflow.indexOf("- name: Mint the admin sweep's session");
const sweepAt = workflow.indexOf("- name: Contrast sweep on the admin surface");
assert.ok(mintAt > 0 && sweepAt > mintAt, "the session must be minted before the sweep reads it");
assert.equal(workflow.split("- name: Contrast sweep on the admin surface").length - 1, 1, "the admin sweep must be one step, not two: a duplicated step measures the panel twice");
const sweepBlock = workflow.slice(sweepAt, workflow.indexOf("Roll back when the deploy fails", sweepAt));
assert.ok(!/ADMIN_CONTRAST_COOKIE[\s\S]{0,400}exit 0/.test(sweepBlock.slice(0, sweepBlock.indexOf("probe="))), "a missing cookie must fail the step, not exit 0 with a notice");
assert.match(sweepBlock, /::error::The admin contrast sweep has no session cookie/, "the missing-cookie path must be an error");
assert.ok(!sweepBlock.includes("workers.dev"), "the sweep must not point at a hostname the admin Worker is not bound to");
assert.match(sweepBlock, /base="https:\/\/zikrmediaofficial\.dpdns\.org"/, "the sweep must use the zone hostname the admin routes are bound to");
assert.match(sweepBlock, /SWEEP_ADMIN_PAGES=1/, "the sweep must know it is measuring admin pages, or its own login-page refusal never fires");
assert.ok(!/echo .*ADMIN_CONTRAST_COOKIE/.test(sweepBlock), "the sweep must never echo the cookie");

server.close();
console.log("admin contrast cookie wiring tests passed");
