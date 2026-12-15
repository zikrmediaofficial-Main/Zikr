import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(".github/workflows/generate-ai-video.yml", "utf8");

// Evaluate the actual job conditions, not a parallel copy of them. These three jobs use
// conjunctions of comparisons against string literals. Reject any unsupported expression
// rather than silently testing a different predicate from the one Actions runs.
function predicate(job) {
  const lines = workflow.split("\n");
  const i = lines.indexOf(`  ${job}:`);
  assert.ok(i >= 0, `Missing workflow job ${job}`);
  const end = lines.findIndex((line, j) => j > i && /^  \S/.test(line));
  const condition = lines.slice(i + 1, end < 0 ? undefined : end)
    .find((line) => line.startsWith("    if: "))?.slice(8);
  assert.ok(condition, `Missing job condition for ${job}`);
  const clauses = condition.split(/\s*&&\s*/).map((clause) => {
    const match = /^(github\.(?:ref|event_name|event\.inputs\.[a-z_]+))\s+(==|!=)\s+'([^']+)'$/.exec(clause);
    assert.ok(match, `Unsupported ${job} condition: ${clause}`);
    return match.slice(1);
  });
  return (context) => clauses.every(([field, op, expected]) => {
    const same = (context[field] ?? "") === expected;
    return op === "==" ? same : !same;
  });
}

const generate = predicate("generate");
const alert = predicate("alert-selftest");
const caption = predicate("caption-render-check");
const ref = "refs/heads/main";

for (const [alertFlag, captionFlag] of [[undefined, undefined], ["true", undefined], [undefined, "true"], ["true", "true"], ["false", "false"]]) {
  test(`main dispatch: alert=${alertFlag ?? "omitted"} caption=${captionFlag ?? "omitted"}`, () => {
    const context = {
      "github.ref": ref,
      "github.event_name": "workflow_dispatch",
      "github.event.inputs.alert_self_test": alertFlag,
      "github.event.inputs.caption_render_check": captionFlag,
    };
    assert.equal(alert(context), alertFlag === "true", "the requested alert proof still runs");
    assert.equal(caption(context), captionFlag === "true", "the requested caption proof still runs");
    assert.equal(generate(context), !alert(context) && !caption(context), "a proof dispatch must not also start production generation");
  });
}

test("ordinary scheduled production generation is unchanged and never runs on a branch", () => {
  const scheduled = { "github.ref": ref, "github.event_name": "schedule" };
  assert.equal(generate(scheduled), true);
  assert.equal(alert(scheduled) || caption(scheduled), false);
  assert.equal(generate({ ...scheduled, "github.ref": "refs/heads/test/proof" }), false);
});
