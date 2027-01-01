import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/ops-purge-paths.yml", "utf8");
assert.ok(workflow.includes("confirmation:"), "confirmation input must exist");
assert.ok(workflow.includes("PURGE_PRODUCTION_CACHE_PATHS"), "typed confirmation token must exist");
// The job must be main-only and confirmation-gated, asserted as the property rather than as one exact
// string. The purge grew a second, wider mode (purge_everything, behind its own word), and a guard that
// pins the whole condition can only be satisfied by never changing the workflow - which is how a guard
// turns into a reason not to fix the thing it guards.
const jobCondition = workflow.split("\n").find((line) => line.trim().startsWith("if: github.ref"));
assert.ok(jobCondition && jobCondition.includes("refs/heads/main"), "the purge job's own condition must be main-only");
assert.ok(
  jobCondition && jobCondition.includes("inputs.confirmation == 'PURGE_PRODUCTION_CACHE_PATHS'"),
  "the named-path purge must still require its typed confirmation",
);
assert.ok(
  jobCondition && jobCondition.includes("inputs.everything == true && inputs.confirmation == 'PURGE_ENTIRE_ZONE'"),
  "the whole-zone purge must require the everything flag AND its own typed confirmation, not either alone",
);
// The named-path edge step printed "0 files" for a purge of one path (run 53012372121, 2026-12-31):
// it counted .result.files, a field Cloudflare does not return when the request purges URLs. The
// number beside the purge must be measured from the request that was sent.
assert.ok(
  !workflow.includes(".result.files"),
  "the edge purge must not report a count from a field the API does not return for a URL purge",
);
assert.ok(
  workflow.includes("sent=\"$(printf '%s' \"$files\" | jq '.files | length')\"") ||
    /sent=.*\.files \| length/.test(workflow),
  "the named-path edge purge must count the files it sent",
);
assert.ok(workflow.includes("environment: production"), "protected production environment must be required");
assert.ok(workflow.includes("between 1 and 20 non-empty comma-separated paths"), "path count must be bounded");
assert.ok(workflow.includes("Duplicate cache purge paths are not allowed"), "duplicate paths must be refused");
assert.ok(workflow.includes('segment === "." || segment === ".."'), "dot-segment paths must be refused");
assert.ok(workflow.includes('path.includes("%")'), "encoded paths must be refused");
assert.ok(workflow.includes('path.includes("?")') && workflow.includes('path.includes("#")'), "query strings and fragments must be refused");
const controlCharacterPattern = String.raw`/[\u0000-\u001f\u007f]/.test(path)`;
assert.ok(workflow.includes(controlCharacterPattern), "control characters must be refused");
const backslashPathGuard = String.raw`path.includes("\\")`;
assert.ok(workflow.includes(backslashPathGuard), "backslash paths must be refused");
assert.ok(workflow.includes("The edge purge will not run"), "an incomplete Worker acknowledgement must stop the edge purge");
assert.ok(workflow.includes("steps.paths.outputs.paths"), "both purge stages must consume validated paths");
assert.ok(!workflow.includes('[ "$purged" -ne "$expected" ]'), "a cache miss must not block a valid edge purge");
assert.ok(workflow.includes("cache misses are no-op"), "Worker cache misses must be treated as idempotent no-ops");

// The acknowledgement is a contract between this workflow and worker.ts, so it is checked
// against worker.ts rather than against a word in this workflow. Searching the workflow for
// "requested" passed for as long as the field was called that and would have gone on passing
// after someone renamed it in the Worker - the workflow would then have failed at runtime,
// on a production cache purge, with the gate still green. Parsing both sides makes a rename
// in worker.ts a red gate here, which is where it is cheap to find.
const worker = readFileSync("worker.ts", "utf8");
const purgeHandlerStart = worker.indexOf("async function handlePurge(");
assert.ok(purgeHandlerStart !== -1, "worker.ts must still define the purge handler");
const purgeHandler = worker.slice(purgeHandlerStart, worker.indexOf("\n}\n", purgeHandlerStart));
const successBody = purgeHandler.match(/return jsonResponse\(\{([^}]*)\},\s*200\)/);
assert.ok(successBody, "the purge handler must return a JSON body with a 200 status");
const acknowledgedFields = successBody[1]
  .split(",")
  .map((field) => field.split(":")[0].trim())
  .filter(Boolean);
assert.deepEqual(
  [...acknowledgedFields].sort(),
  ["purged", "requested", "version"],
  "the purge response shape changed in worker.ts, so this workflow's acknowledgement check must change with it",
);

// Every field this workflow reads out of the purge response has to be one the Worker returns.
const acknowledgedFromWorkflow = workflow
  .split("\n")
  .filter((line) => line.includes("/tmp/purge.json"))
  .flatMap((line) => [...line.matchAll(/'\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((match) => match[1]));
assert.ok(acknowledgedFromWorkflow.length >= 2, "the workflow must read the acknowledgement counts, not just the status");
for (const field of acknowledgedFromWorkflow) {
  assert.ok(
    acknowledgedFields.includes(field),
    `the workflow reads .${field} from the purge response, which worker.ts does not return (${acknowledgedFields.join(", ")})`,
  );
}
assert.ok(
  acknowledgedFromWorkflow.includes("requested") && workflow.includes('if [ "$requested" -ne "$expected" ]; then'),
  "the Worker must acknowledge every requested item before the edge purge runs",
);
console.log("production cache purge: main-only, confirmed, bounded, and safe for Worker cache misses");
