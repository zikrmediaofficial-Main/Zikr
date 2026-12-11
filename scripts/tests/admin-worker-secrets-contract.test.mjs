// The admin Worker serves every /admin* page, and those pages read through the
// service-role REST helper because RLS is what stops a public read.
//
// On 2026-12-11 the panel's settings page answered «ADMIN ERROR … مرجع الخطأ 3871462246»
// and the dashboard had been showing «حالة البيانات: جزئية» since the admin surface moved
// to its own Worker: zikr-admin carried only ZIKR_SECRETS_KEY, while its sibling carried
// the whole set. Every admin read that bypasses RLS failed, and nothing in the deploy
// noticed because /admin answers 307 whether or not the page behind it can load its data.
//
// This holds the provisioning step in the deploy, so a rebuilt Worker cannot come back
// without the key.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

const steps = workflow
  .split("\n      - name: ")
  .slice(1)
  .map((chunk) => ({ name: chunk.split("\n")[0].trim(), body: chunk }));

const indexOf = (name) => {
  const index = steps.findIndex((step) => step.name === name);
  assert.notEqual(index, -1, `the deploy workflow no longer has a step named "${name}"`);
  return index;
};

const adminDeploy = indexOf("Deploy the admin worker");
const provision = indexOf("Provision the admin Worker's service-role key");
const restore = indexOf("Restore the full tree for the public build");

assert.ok(adminDeploy < provision, "the secret must be provisioned on the Worker that was just deployed");
// The admin half moved after the public deploy on 2026-12-12, so that the public Worker
// ships the asset set before the admin Worker ships HTML that references it. Provisioning
// stays with its deploy: the Worker is deployed, then provisioned, then probed.
assert.ok(restore < adminDeploy, "the admin Worker deploys after the public build, not before the tree is restored");

const step = steps[provision].body;
assert.match(step, /workers\/scripts\/zikr-admin\/secrets/, "the step must target the zikr-admin Worker");
assert.match(step, /secret_name="SUPABASE_SERVICE_ROLE_KEY"/, "the step must name SUPABASE_SERVICE_ROLE_KEY as the secret it sets");
assert.match(step, /\{name:\$name,text:\$v,type:"secret_text"\}/, "the step must send the secret as a secret_text binding");
assert.match(step, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/, "the value must come from the repository secret");
assert.match(step, /\.success == true/, "the step must fail when Cloudflare rejects the key");
assert.match(step, /rm -f \/tmp\/admin-service-role\.json/, "the temporary file holding the key must be removed");

// The key must never be echoed: the repo scans client assets for it, and a log line is
// just as public.
assert.doesNotMatch(step, /echo[^\n]*\$SUPABASE_SERVICE_ROLE_KEY\b/, "the step must not print the key");

console.log("admin-worker-secrets-contract: the admin Worker is provisioned with the service-role key on every deploy");
