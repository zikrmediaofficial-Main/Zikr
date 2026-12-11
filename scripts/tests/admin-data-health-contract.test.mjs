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

const read = (path) => readFileSync(path, "utf8");

const probe = read("src/features/admin/services/data-health.ts");
const route = read("src/app/api/admin/data-health/route.ts");
const healthPage = read("src/app/(ar)/admin/health/page.tsx");
const workflow = read(".github/workflows/deploy-cloudflare.yml");

// 1. The probe reads a real row through the shared helper, and fails closed on an empty read.
assert.match(probe, /supabaseServerAdminRequest/, "the probe must use the same service-role helper every admin page uses");
assert.match(probe, /\/rest\/v1\/admin_settings\?select=key&limit=1/, "the probe must read a real row, not a count or a ping");
assert.match(probe, /count > 0 \? "ok" : "no_rows"/, "an empty read is a failure, not a pass");
assert.match(probe, /catch \(error\)[\s\S]*code: "read_failed"/, "a thrown read must be reported as a failure");

// 2. The endpoint answers one shared secret header, and answers nothing useful without it.
assert.match(route, /process\.env\.ZIKR_HEALTH_TOKEN/, "the endpoint must compare against the provisioned health token");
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
assert.match(workflow, /ZIKR_HEALTH_TOKEN/, "the deploy must provision the health token on the admin Worker");
assert.match(workflow, /\/api\/admin\/data-health/, "the deploy must call the data-health probe");
assert.match(workflow, /if \[ "\$code" != "200" \]; then[\s\S]{0,240}exit 1/, "the deploy must fail the job when the probe does not answer 200");

const probeStep = workflow.slice(workflow.indexOf("Prove the admin Worker can read its data"));
assert.ok(probeStep.indexOf("x-zikr-health-token") < probeStep.indexOf("exit 1"), "the probe request must carry the header before any failure path");

console.log("admin-data-health-contract: the probe exists, the panel shows it, and the deploy fails on it");
