// The admin surface is behind a session. Without one the panel answers with its login page, which
// measures as a handful of clean elements - so a caller that asks for admin pages without a cookie
// must be refused, not quietly handed a clean report of the login screen. This is the half of #73
// that main did not have, and it is a refusal, so it has to be provable.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const run = (env) =>
  spawnSync(process.execPath, ["scripts/contrast-sweep.mjs"], {
    env: { ...process.env, ...env, SWEEP_BASE_URL: "http://127.0.0.1:9" },
    encoding: "utf8",
    timeout: 30_000,
  });

// Admin pages requested, no session: refused before the browser is even asked to measure.
{
  const result = run({ SWEEP_ADMIN_PAGES: "/admin,/admin/video", SWEEP_SESSION_COOKIE: "" });
  assert.equal(result.status, 2, "admin pages without a session must exit 2, not measure the login page");
  assert.match(result.stderr, /refusing to measure a login page and call it the panel/);
}

// Public pages, no session: not refused. The check must not turn every sweep into a failure.
{
  const result = run({ SWEEP_ADMIN_PAGES: "", SWEEP_SESSION_COOKIE: "" });
  assert.notEqual(result.status, 2, "a public sweep must not be refused for want of a session");
}

console.log("contrast admin session refusal: admin pages without a cookie are refused, public sweeps are not");
