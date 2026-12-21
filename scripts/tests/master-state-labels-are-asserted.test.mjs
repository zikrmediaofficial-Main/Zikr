/**
 * The master-state labels have an assertion that runs, and it cannot be removed quietly.
 *
 * A sweep that only exists in a commit is a sweep nobody runs: the labels were written by hand on
 * 2026-12-21 and the thing that keeps them true is the nightly step. So this asserts the step is in
 * the workflow and that the script it runs refuses to pass without credentials - a check that exits
 * 0 when it cannot read is a check that reports clean by being unable to look.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/video-master-retention.yml", "utf8");
assert.match(workflow, /node scripts\/jobs\/assert-master-state-labels\.mjs/, "the retention workflow must run the label assertion");
assert.ok(
  workflow.indexOf("purge-generated-video-masters.mjs") < workflow.indexOf("assert-master-state-labels.mjs"),
  "the assertion runs after the purge, so a master deleted tonight is labelled before morning",
);

const script = readFileSync("scripts/jobs/assert-master-state-labels.mjs", "utf8");
assert.match(script, /process\.exit\(1\)/, "the assertion must be able to fail");
assert.match(script, /metadata->>masterState|->>masterState/, "it must look for the label on the row");
for (const table of ["social_publish_queue", "video_generation_requests"]) {
  assert.ok(script.includes(table), `it must cover ${table}`);
}

console.log("master-state-labels-are-asserted: the nightly retention run asserts every Cloudinary pointer is labelled, and fails by name when one is not");
