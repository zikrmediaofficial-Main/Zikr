// The admin Worker reads everything through the service-role helper, and for its first 46
// hours it had no service-role key: every admin screen rendered «غير متاح», the settings page
// threw, and no deploy noticed, because /admin answers 307 whether or not the page behind it
// can read anything.
//
// This holds the guard for that class:
//   - a probe that reads one real row through the same helper every page uses;
//   - a health-screen card that shows the probe failing, loudly;
//   - a machine-only endpoint the deploy calls, which answers one shared secret header with
//     a boolean and a code and nothing else;
//   - a deploy step that fails the job when the probe is not ok.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const read = (path) => stripComments(readFileSync(path, "utf8"));

const probe = read("src/features/admin/services/data-health.ts");
const route = read("src/app/api/admin/data-health/route.ts");
const healthPage = read("src/app/(ar)/admin/health/page.tsx");
const workflow = read(".github/workflows/deploy-cloudflare.yml");

// 1. The probe reads a real row through the shared helper, and fails closed on an empty read.
assert.match(probe, /supabaseServerAdminRequest/, "the probe must use the same service-role helper every admin page uses");
assert.match(probe, /\/rest\/v1\/admin_settings\?select=key&limit=1/, "the probe must read a real row, not a count or a ping");
assert.match(
  probe,
  /if \(count === 0\)[\s\S]{0,140}ok: false[\s\S]{0,140}code: "no_rows"/,
  "an empty read is a failure, not a pass",
);
assert.match(probe, /catch \(error\)[\s\S]*code: "read_failed"/, "a thrown read must be reported as a failure");
// The settings read is not the whole guard: a deploy passed it on 2026-12-15 while every admin
// page redirected to /access-unavailable?reason=assignment_lookup_failed, because the role
// lookup is a second query. Both must be probed, and the code must say which half failed.
assert.match(
  probe,
  /\/rest\/v1\/admin_role_assignments\?select=role&limit=1/,
  "the probe must also read the table getAdminAccess uses for the delegated role",
);
assert.match(probe, /code: "assignment_read_failed"/, "a failed assignment read must name itself, not read as a settings failure");
assert.ok(
  probe.indexOf("admin_role_assignments") > probe.indexOf("admin_settings"),
  "the settings read stays first, so a missing service-role key still reads as read_failed",
);

// 2. The endpoint answers one shared secret header, and answers nothing useful without it.
assert.match(route, /process\.env\.ADMIN_HEALTH_TOKEN/, "the endpoint must compare against the provisioned health token");
assert.match(route, /x-zikr-health-token/, "the endpoint must read the shared secret header");
assert.match(route, /status: 404/, "a caller without the token must get a 404, not a 401 that confirms the route");
assert.match(route, /\{ ok: probe\.ok, code: probe\.code \}/, "the body must be a boolean and a code");
for (const leaked of ["rows:", "count:", "ms:", "detail:"]) {
  assert.ok(!route.includes(leaked), `the endpoint must not return ${leaked.replace(":", "")}`);
}

// 3. The health screen shows the probe, and says what a failure means.
assert.match(healthPage, /probeAdminDataRead\(\)/, "the health page must run the probe");
assert.match(healthPage, /dataRead\.ok \? "تعمل" : "معطلة"/, "the health page must state the read state plainly");
assert.match(healthPage, /role=\{dataRead\.ok \? undefined : "alert"\}/, "a failed read must be an alert");

// 4. The deploy provisions the token and fails when the probe is not ok.
assert.match(workflow, /secret_name="ADMIN_HEALTH_TOKEN"/, "the deploy must provision the health token on the admin Worker under the name the route reads");
assert.match(workflow, /ADMIN_HEALTH_TOKEN: \$\{\{ secrets\.ADMIN_HEALTH_TOKEN \}\}/, "the deploy must take the health token from a repository secret");
assert.match(
  workflow,
  /if \[ -z "\$\{ADMIN_HEALTH_TOKEN:-\}" \]; then[\s\S]{0,200}exit 1/,
  "the deploy must fail when the health token secret has no value, instead of sending an empty header",
);
assert.match(workflow, /\/api\/admin\/data-health/, "the deploy must call the data-health probe");
// The probe has three outcomes, not two, and the contract is now the full classification:
// a Worker that answers badly fails the deploy by name, and an edge refusal (Error 1027, Bot
// Fight Mode, no connection) does not, because the request never reached the Worker and says
// nothing about the deploy. The old rule failed both, which is how a platform limit was read as
// a deploy defect on 2026-12-11.
assert.match(
  workflow,
  /echo "::error::the admin Worker cannot read its data \(HTTP \$code\)[\s\S]{0,260}exit 1/,
  "the deploy must still fail the job when the Worker answers and its answer is not a successful read",
);
assert.match(
  workflow,
  /if \[ -n "\$refused" \]; then[\s\S]{0,400}exit 0/,
  "a refusal by the edge must be reported and must not fail the deploy",
);
assert.match(
  workflow,
  /grep -qiE '<!doctype html>\|error code: \?\[0-9\]\+\|\^error'/,
  "a refusal must be recognised by the edge's body, because the Worker always answers JSON",
);
assert.match(
  workflow,
  /000\|403\|429\|1027\|500\|502\|503\|504\) refused="\$code"; break/,
  "a refusal code must end the loop, so a later attempt cannot clear it",
);

const probeStep = workflow.slice(workflow.indexOf("Prove the admin Worker can read its data"));
const guardAt = probeStep.indexOf('if [ -z "${ADMIN_HEALTH_TOKEN:-}" ]');
const headerAt = probeStep.indexOf("x-zikr-health-token");
const failAt = probeStep.indexOf('echo "::error::the admin Worker cannot read its data');
const refusalAt = probeStep.indexOf('if [ -n "$refused" ]');
assert.ok(guardAt >= 0 && guardAt < headerAt, "the step must refuse to run on an empty token before it sends the header");
assert.ok(headerAt >= 0 && headerAt < failAt, "the probe request must carry the header before the failure check on its answer");
assert.ok(refusalAt >= 0 && refusalAt < failAt, "a refusal must be decided before the Worker-failure branch can fail the deploy");

console.log("admin-data-health-contract: the probe exists, the panel shows it, and the deploy fails on it");
