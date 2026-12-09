import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const script = "scripts/supabase-pooler-url.py";
const ref = "zqtssvlvmkzeeyqghqfk";

function run(env) {
  return spawnSync("python3", [script], {
    env: { ...process.env, EXPECTED_PROJECT_REF: ref, SUPABASE_REGION: "eu-west-2", ...env },
    encoding: "utf8",
  });
}

const direct = run({
  SUPABASE_DB_URL: `postgresql://postgres:abc%40def@db.${ref}.supabase.co:5432/postgres?sslmode=require`,
});
assert.equal(direct.status, 0, direct.stderr);
assert.equal(
  direct.stdout.trim(),
  `postgresql://postgres.${ref}:abc%40def@aws-0-eu-west-2.pooler.supabase.com:5432/postgres?sslmode=require`,
  "the direct endpoint must be rewritten to the IPv4 pooler with the project-qualified user",
);
assert.ok(!direct.stdout.includes("%2540"), "the password must not be double-encoded");

const alreadyPooler = run({
  SUPABASE_DB_URL: `postgresql://postgres.${ref}:secret@aws-0-eu-west-2.pooler.supabase.com:5432/postgres?sslmode=require`,
});
assert.equal(alreadyPooler.status, 0, alreadyPooler.stderr);
assert.equal(alreadyPooler.stdout.trim(), `postgresql://postgres.${ref}:secret@aws-0-eu-west-2.pooler.supabase.com:5432/postgres?sslmode=require`);

const wrongHost = run({ SUPABASE_DB_URL: "postgresql://postgres:secret@db.otherref.supabase.co:5432/postgres" });
assert.notEqual(wrongHost.status, 0, "a foreign host must be refused rather than rewritten");

const missing = run({ SUPABASE_DB_URL: "" });
assert.notEqual(missing.status, 0, "a missing URL must fail loudly");

console.log("Supabase pooler URL rewrite contract passed.");
