#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const script = "scripts/verify-public-assets-no-secret.mjs";
const directory = await mkdtemp(join(tmpdir(), "zikr-public-assets-"));
const secret = "test_service_role_sentinel_ABC123";

try {
  await mkdir(join(directory, "nested"));
  await writeFile(join(directory, "nested", "app.js"), "window.publicConfig = true;");
  const safe = spawnSync(process.execPath, [script, directory], {
    encoding: "utf8",
    env: { ...process.env, SUPABASE_SERVICE_ROLE_KEY: secret },
  });
  assert.equal(safe.status, 0, safe.stderr);
  assert.match(safe.stdout, /Public asset secret scan passed/);

  await writeFile(join(directory, "nested", "page.html"), "<p>" + secret + "</p>");
  const leaked = spawnSync(process.execPath, [script, directory], {
    encoding: "utf8",
    env: { ...process.env, SUPABASE_SERVICE_ROLE_KEY: secret },
  });
  assert.notEqual(leaked.status, 0, "a leaked secret in a public asset must fail the scan");
  assert.match(leaked.stderr, /service-role secret was found/);
  assert.ok(!(leaked.stdout + leaked.stderr).includes(secret), "the test must never print the secret");
} finally {
  await rm(directory, { recursive: true, force: true });
}

console.log("public asset service-role secret scan: safe output passes; injected secret is refused");
