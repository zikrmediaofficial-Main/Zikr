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
// The workflow is YAML, and stripComments is a JavaScript scanner: an apostrophe in a YAML comment
// ("next build's workers") opens a single-quoted string that never closes, so everything after it
// is blanked and this suite fails on a deploy file that plainly contains the token provisioning.
// YAML `#` lines go first and by hand - the same pattern deploy-bump-fails-the-step.test.mjs uses -
// so only code reaches the stripper, and neither step changes the line count.
const workflow = stripComments(
  readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8").replace(/^[ \t]*#.*$/gm, ""),
);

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
// The probe has three outcomes, not two, and the classification moved into a module so it can be
// proved rather than asserted: scripts/ci/admin-data-probe-verdict.mjs decides from the BODY, and
// scripts/tests/admin-data-probe-verdict.test.mjs exercises it - the Worker's own JSON, an edge
// challenge, the hold in force, the hold expired, and a hold date written in the past.
//
// What this test pins is that the deploy still asks it and still exits with its answer. The rule it
// protects is unchanged: a Worker that answers and cannot read its data must not leave the deploy
// green. The old step compared the status code and called a 503 with the Worker's own
// {"ok":false,"code":"read_failed"} a refusal by the edge, which is how a read failure was reported
// as a bot rule on 2026-12-22.
assert.match(
  workflow,
  /node scripts\/ci\/admin-data-probe-verdict\.mjs --kind --code "\$code"/,
  "the step must ask the verdict module what it saw instead of deciding from the status code itself",
);
assert.match(
  workflow,
  /if \[ "\$kind" = "edge-refused" \]; then[\s\S]{0,60}break/,
  "a refusal at the edge must end the loop, so a later attempt cannot clear it",
);
assert.match(
  workflow,
  /if \[ -n "\$refused" \]; then[\s\S]{0,80}verdict "\$refused"[\s\S]{0,40}exit \$\?/,
  "the deploy must exit with the verdict, so a refusal still fails it",
);
assert.match(
  workflow,
  /verdict "\$code"\n          exit \$\?/,
  "the deploy must exit with the verdict, so a Worker that answers and cannot read still fails the job",
);
// The hold is the owner's decision of 22 December: the Supabase restriction runs to 6 January 2027
// and nobody here can fix it, so the read failure is a warning with an expiry rather than a deploy
// that is red for fifteen days. A hold with no date, or a date the step never passes to the
// verdict, would hold nothing - so both are pinned.
assert.match(
  workflow,
  /ADMIN_DATA_PROBE_HOLD_UNTIL: "2027-01-06"/,
  "the read failure must be held to a dated day, not indefinitely",
);
assert.match(
  workflow,
  /--hold-until "\$\{ADMIN_DATA_PROBE_HOLD_UNTIL:-\}"/,
  "the verdict must be told about the hold, or the hold does nothing",
);

const probeStep = workflow.slice(workflow.indexOf("Prove the admin Worker can read its data"));
const guardAt = probeStep.indexOf('if [ -z "${ADMIN_HEALTH_TOKEN:-}" ]');
const headerAt = probeStep.indexOf("x-zikr-health-token");
const kindAt = probeStep.indexOf("admin-data-probe-verdict.mjs --kind");
const refusalAt = probeStep.indexOf('if [ -n "$refused" ]');
// The last one, not the first: the ok path inside the loop also calls the verdict, and the
// order that matters is that the refusal is decided before the read-failure verdict runs.
const finalVerdictAt = probeStep.lastIndexOf('verdict "$code"');
assert.ok(guardAt >= 0 && guardAt < headerAt, "the step must refuse to run on an empty token before it sends the header");
assert.ok(headerAt >= 0 && headerAt < kindAt, "the probe request must carry the header before anything classifies its answer");
assert.ok(refusalAt >= 0 && refusalAt < finalVerdictAt, "a refusal must be decided before the read-failure verdict can fail the deploy");

console.log("admin-data-health-contract: the probe exists, the panel shows it, and the deploy fails on it");
