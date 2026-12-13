import assert from "node:assert/strict";
import { buildCloudServiceChecks, buildDatabaseConnectionCheck, supabaseHost } from "../../src/features/admin/omnis/cloud-services";

// The page runs on Cloudflare Workers. It used to report a "Vercel environment" row,
// which could never be satisfied there: a permanent red mark for a requirement that no
// longer exists. These assertions pin the replacement and the missing/unreadable split.
const workerEnv = {
  ALLOWED_HOSTS: "zikrmediaofficial.dpdns.org",
  NEXT_PUBLIC_SITE_URL: "https://zikrmediaofficial.dpdns.org",
  CF_PAGES_COMMIT_SHA: "abcdef1234567",
  SUPABASE_URL: "https://proj.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "SECRET-SERVICE",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "SECRET-ANON",
  CLOUDINARY_CLOUD_NAME: "demo",
  CLOUDINARY_API_KEY: "k",
  CLOUDINARY_API_SECRET: "SECRET-CLD",
  GITHUB_DISPATCH_TOKEN: "SECRET-GH",
};

const checks = buildCloudServiceChecks(workerEnv);
assert.ok(checks.every((check) => check.ok), "a fully configured worker must report every row as satisfied");
assert.ok(!checks.some((check) => check.key.startsWith("vercel")), "the retired Vercel requirement must not be reported");
assert.ok(!checks.some((check) => check.label.includes("Vercel")), "no row may name Vercel as a requirement");
assert.equal(checks.find((check) => check.key === "cloudflare-worker")?.status, "ok");
assert.equal(checks.find((check) => check.key === "deployment-commit")?.detail, "abcdef1");

const text = JSON.stringify(checks);
for (const secret of ["SECRET-SERVICE", "SECRET-ANON", "SECRET-CLD", "SECRET-GH"]) {
  assert.ok(!text.includes(secret), "no secret values in output");
}

const empty = buildCloudServiceChecks({});
assert.ok(empty.every((check) => !check.ok));
assert.equal(empty.find((check) => check.key === "cloudflare-worker")?.status, "missing", "an unset worker variable is missing, not unreadable");
assert.equal(
  empty.find((check) => check.key === "deployment-commit")?.status,
  "unreadable",
  "a runtime that cannot name its commit is unknown, not missing",
);
assert.equal(empty.find((check) => check.key === "supabase-url")?.status, "missing");
assert.equal(empty.find((check) => check.key === "storage-cloudinary")?.status, "missing");

const unparseable = buildCloudServiceChecks({ SUPABASE_URL: "not a url" });
assert.equal(
  unparseable.find((check) => check.key === "supabase-url")?.status,
  "invalid",
  "a configured but unreadable URL is invalid, not missing",
);

const partialCloudinary = buildCloudServiceChecks({ CLOUDINARY_CLOUD_NAME: "demo" });
const cloudinary = partialCloudinary.find((check) => check.key === "storage-cloudinary");
assert.equal(cloudinary?.status, "invalid", "a half-configured storage is invalid, not missing");
assert.match(cloudinary?.detail ?? "", /CLOUDINARY_API_KEY/, "the detail must name what is missing");

assert.equal(
  buildDatabaseConnectionCheck({ configured: false, reachable: false }).status,
  "missing",
  "an unconfigured database was never tested, so it is missing rather than unreachable",
);
assert.equal(buildDatabaseConnectionCheck({ configured: true, reachable: true }).status, "ok");
const failedConnection = buildDatabaseConnectionCheck({ configured: true, reachable: false, error: "timeout" });
assert.equal(failedConnection.status, "unreadable", "a failed connection attempt is unreadable, not missing");
assert.match(failedConnection.detail, /timeout/);

assert.equal(supabaseHost("not a url"), null);
console.log("cloud-services tests passed: no Vercel requirement, missing and unreadable kept apart.");
