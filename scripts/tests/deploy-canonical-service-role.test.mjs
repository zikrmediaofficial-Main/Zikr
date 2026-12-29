import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const start = workflow.indexOf("name: Validate and provision the canonical service-role key on both Workers");
assert.notEqual(start, -1, "the deployment must validate the canonical service-role key");
const end = workflow.indexOf("The check that would have caught 2026-12-09", start);
assert.notEqual(end, -1, "the service-role provisioning step must be bounded");
const block = workflow.slice(start, end);

assert.match(block, /claims\.ref !== "ntflviervzcsrxndbpuk"/);
assert.match(block, /claims\.role !== "service_role"/);
assert.match(block, /for script in zikr zikr-admin; do/);
assert.match(block, /workers\/scripts\/\$script\/secrets/);
assert.ok(
  block.indexOf("claims.ref !==") < block.indexOf("workers/scripts/$script/secrets"),
  "the JWT project and role must be validated before a secret is written",
);
assert.match(block, /ADMIN_HEALTH_TOKEN/);

console.log("Canonical Supabase service-role provisioning: project claim, role claim, both Workers and admin probe passed");
