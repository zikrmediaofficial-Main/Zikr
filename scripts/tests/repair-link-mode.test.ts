/**
 * The repair pass must be told which mode it is in, and a pass that cannot spend must still measure.
 *
 * Two defects, both of which made the daily dead-link batch produce nothing for three days:
 *
 *   1. The mode was an inverted flag. `REPAIR_LINK_DRY_RUN` was read as "dry when it is exactly
 *      true", so a missing variable meant a LIVE repair. The wake prompt that drove the job said
 *      "the real run with REPAIR_LINK_DRY_RUN=false", which is only correct by accident.
 *   2. When the upload reserve left no quota, the job returned before it listed the channel, so the
 *      summary said `candidates: 0` and the backlog read as empty while it was 635. On 2026-12-20
 *      the same code reported 0 candidates for a backlog that measured 820 once it was allowed to
 *      look.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const job = readFileSync("scripts/jobs/repair-channel-links.ts", "utf8");

test("the mode is required and named, and the retired flag is refused", () => {
  assert.match(job, /REPAIR_LINK_MODE/, "the mode has a name of its own");
  assert.match(job, /mode !== "dry" && mode !== "live"/, "anything but dry or live is refused");
  assert.match(job, /REPAIR_LINK_DRY_RUN is retired/, "the old flag is refused rather than silently honoured");
  assert.match(job, /const dryRun = mode === "dry";/, "the mode decides, not the presence of a variable");
  assert.doesNotMatch(
    job,
    /REPAIR_LINK_DRY_RUN \?\? ""\)\.trim\(\)\.toLowerCase\(\) === "true"/,
    "the inverted read must be gone, not left beside the new one",
  );
});

test("a stand-down still lists the channel and reports the backlog", () => {
  const standDown = job.indexOf("if (maxUpdates === 0) {");
  const listing = job.indexOf("await channelVideoIds(token)");
  assert.ok(standDown > 0, "the stand-down branch exists");
  assert.ok(listing > standDown, "and the channel is listed after it, so candidates are measured either way");
  const branch = job.slice(standDown, listing);
  assert.doesNotMatch(branch, /return summary;/, "the stand-down must not return before the listing");
  assert.match(branch, /measuring the backlog without repairing/, "and it says so in the log");
});

test("the repair loop is bounded by the quota it computed, and a rehearsal is not", () => {
  assert.match(
    job,
    /if \(!dryRun && summary\.repaired >= maxUpdates\) break;/,
    "a live run stops at the computed budget; a rehearsal spends nothing, so it reads every candidate and reports what a real run would do",
  );
});

test("a live run names the descriptions it rewrote, not only how many", () => {
  // The run that rewrote twelve descriptions on 2026-12-22 could not say which twelve: live mode printed
  // a count and named only its refusals and failures, and the ids could not be recovered afterwards because
  // candidates are ordered by CURRENT view count, so the live order moves between a rehearsal and a run.
  assert.match(job, /repairedIds: string\[\];/, "the summary carries the ids it repaired");
  assert.match(job, /repairedSamples: Array<\{ id: string; title: string; before: string; after: string \}>;/, "and the first few before/after pairs, which is what the eye check reads");
  const success = job.indexOf("if (result.ok) {");
  const push = job.indexOf("summary.repairedIds.push(video.id)");
  const refused = job.indexOf("summary.refused.push({ id: video.id, status: result.status, reason: result.reason });");
  assert.ok(success > 0 && push > success, "the id is recorded in the success branch");
  assert.ok(refused > push, "and before the refusal branch, which names its own ids");
  assert.match(job, /before: current,/, "the sample keeps the text as it was, not as it became");
});

test("the run records each description before it overwrites it, from the list it actually selected", () => {
  // A before-text captured outside the run is a guess at which videos it will pick, and the guess is
  // wrong often enough to matter: candidates are ordered by CURRENT view count, so the order moves
  // between the capture and the pass. On 2026-12-22 two runs in a row each rewrote descriptions that
  // nobody had a before-text for, and a published description has no undo. So the run keeps it itself.
  const workflow = readFileSync(".github/workflows/repair-channel-links.yml", "utf8");
  assert.match(job, /REPAIR_CAPTURE_PATH/, "the capture path is a named input, not an assumption");
  assert.match(
    job,
    /if \(CAPTURE_PATH\) writeFileSync\(CAPTURE_PATH, ""\);/,
    "each run starts from an empty file rather than inheriting the previous run's lines",
  );
  const update = job.indexOf("await updateDescription(");
  const record = job.lastIndexOf("recordBeforeEdit(summary, {");
  assert.ok(record > 0, "the edit loop records the text it is about to replace");
  assert.ok(update > record, "and records it before the call that overwrites it, not after");
  assert.match(
    job,
    /appendFileSync\(CAPTURE_PATH/,
    "synchronously, so the line cannot still be in flight when the description changes",
  );
  assert.match(workflow, /REPAIR_CAPTURE_PATH: \/tmp\/repair-channel-links-capture\.jsonl/, "the workflow hands the run a path");
  assert.match(
    workflow,
    /actions\/upload-artifact@v\d+/,
    "and keeps the file, so it outlives the runner - the version is the repo's business, not this test's",
  );
});
