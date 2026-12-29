/**
 * The gate tests the merge result, not the branch head.
 *
 * Three times on 2026-12-21 a lane read a red `ZIKR / Quality Gate` that was red about a tree main
 * had already fixed: the branch was cut before the fix landed, the suite ran against the branch
 * head, and the red was a statement about a tree that no longer existed. Each one cost a rebase and
 * a round of messages to find out the code was fine, and the third happened four minutes after the
 * rule against it was written down.
 *
 * A sentence does not change behaviour; a step does. So the gate's first step merges the base
 * branch into the checked-out tree before anything reads it, and the suite runs against the tree
 * the merge would produce.
 *
 * This test holds the step's shape, because the step is the kind of thing a later edit tidies away:
 * a step that only *reports* how far behind a branch is looks almost identical in a diff and does
 * not fix anything.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { stripComments, stripCommentsForFile } from "../lib/source-code.mjs";

const workflow = stripCommentsForFile(".github/workflows/quality-gate.yml", readFileSync(".github/workflows/quality-gate.yml", "utf8"));

const stepStart = workflow.indexOf("- name: Test the merge result, not the branch head");
const stepEnd = workflow.indexOf("- name: Validate all GitHub Actions workflows");

test("the gate has a step that tests the merge result", () => {
  assert.ok(stepStart > 0, "the Quality Gate must carry a 'Test the merge result' step");
  assert.ok(stepEnd > stepStart, "and it must sit before the rest of the gate, which reads the tree");
});

const step = workflow.slice(stepStart, stepEnd > stepStart ? stepEnd : undefined);

test("it merges the base branch rather than only reporting the distance", () => {
  // The difference between a fix and a message: `rev-list --count` alone tells a reader the branch
  // is behind and changes nothing. The merge is what makes the tree under test the merged tree.
  assert.match(step, /merge --no-edit[^\n]*origin\/\$\{BASE_REF\}/, "the step must merge the base branch into the tree under test");
  assert.match(step, /rev-list --count/, "and it should say how far behind the branch was, so the log explains itself");
});

test("a branch that does not merge cleanly fails the gate with its own words", () => {
  assert.match(
    step,
    /::error::this branch does not merge cleanly into \$\{BASE_REF\} at \$\{base_sha\}/,
    "a conflict must be named as a conflict, not left to fail somewhere inside the suite",
  );
});

test("it runs for pull requests only, and the base comes from the event", () => {
  assert.match(step, /if: github\.event_name == 'pull_request'/, "a push to main is already the merged tree");
  assert.match(step, /BASE_REF: \$\{\{ github\.base_ref \}\}/, "the base is the event's base, never a hard-coded main");
  assert.match(step, /HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/, "the log names the head it merged");
});
