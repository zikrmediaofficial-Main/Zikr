import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatFatalFailureVerdict, formatRunFailureAnnotation } from "../jobs/run-failure-annotation";

function test(name: string, fn: () => void) {
  fn();
  console.log(`ok - ${name}`);
}

test("a verdict sentence becomes one error annotation", () => {
  const line = formatRunFailureAnnotation(
    "Social insights sync completed with 2 provider failure(s): (#12) singular statuses API is deprecated.",
  );
  assert.ok(line.startsWith("::error::[background-jobs] Run failed: "), line);
  assert.ok(line.includes("singular statuses API is deprecated"), line);
});

test("a stack trace cannot split the command into lines", () => {
  const line = formatRunFailureAnnotation(new Error("boom\n    at main (/app/scripts/run-background-jobs.ts:1:1)"));
  assert.equal(line.includes("\n"), false, "an annotation is one line");
  assert.ok(line.includes("%0A"), line);
});

test("percent signs are escaped so the runner does not eat them", () => {
  const line = formatRunFailureAnnotation("stalled at 50% of capacity");
  assert.ok(line.includes("50%25 of capacity"), line);
});

test("a long message is capped", () => {
  const line = formatRunFailureAnnotation("x".repeat(20000));
  assert.ok(line.length <= 6000, `length ${line.length}`);
});

test("the worker wires the annotation into its failure path", () => {
  const source = readFileSync(join(process.cwd(), "scripts/run-background-jobs.ts"), "utf8");
  assert.ok(source.includes("formatRunFailureAnnotation("), "run-background-jobs.ts must emit the annotation");
});


test("a fatal verdict names every failed item, not just the count", () => {
  const sentence = formatFatalFailureVerdict(2, [{ id: "2a40dd30" }, { id: "9cd628ae" }]);
  assert.equal(
    sentence,
    "Background jobs completed with 2 fatal failure(s): 2a40dd30, 9cd628ae; per-item video failures remain recorded in the run audit.",
  );
});

test("a verdict with nothing to name says so plainly instead of trailing a colon", () => {
  const sentence = formatFatalFailureVerdict(2, []);
  assert.equal(
    sentence,
    "Background jobs completed with 2 fatal failure(s); per-item video failures remain recorded in the run audit.",
  );
  assert.equal(sentence.includes(":  "), false);
});

test("a long list is capped and says how many it left out", () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ id: `row-${i}` }));
  const sentence = formatFatalFailureVerdict(10, items);
  assert.ok(sentence.includes("row-0"), sentence);
  assert.ok(sentence.includes("row-7"), sentence);
  assert.equal(sentence.includes("row-8"), false, "only the first eight are named");
  assert.ok(sentence.includes("(+2 more)"), sentence);
});

test("a count larger than the named items still accounts for the rest", () => {
  const sentence = formatFatalFailureVerdict(3, [{ id: "2a40dd30" }]);
  assert.ok(sentence.includes("2a40dd30 (+2 more)"), sentence);
});

test("a repeated id is named once and the rest is still accounted for", () => {
  const sentence = formatFatalFailureVerdict(2, [{ id: "abc" }, { id: "abc" }]);
  assert.ok(sentence.includes(": abc (+1 more);"), sentence);
  assert.equal(sentence.split("abc").length - 1, 1, "the id appears once");
});

test("the worker wires the verdict and the queue reports which rows failed", () => {
  const worker = readFileSync(join(process.cwd(), "scripts/run-background-jobs.ts"), "utf8");
  assert.ok(worker.includes("formatFatalFailureVerdict("), "the verdict must name its failures");
  const queue = readFileSync(join(process.cwd(), "scripts/jobs/template-video-automation.ts"), "utf8");
  assert.ok(queue.includes("failedItems.push("), "the queue must record the rows it failed");
});

console.log("run-failure-annotation: all checks passed");
