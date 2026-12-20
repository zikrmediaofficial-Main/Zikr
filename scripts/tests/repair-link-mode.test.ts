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
