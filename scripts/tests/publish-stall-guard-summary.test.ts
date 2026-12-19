import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { appendRunSummary } from "../jobs/publish-stall-guard";

/**
 * The run summary is the half of the alarm a person actually reads. A red run with no sentence on
 * it says only that something is wrong, and the reason lives in a JSON line in the log that nobody
 * opens from the Actions list.
 *
 * Two properties matter and both fail quietly: the verdict must reach the file GitHub renders, and
 * a write that fails must never take the guard down. A guard that dies while reporting its own
 * verdict is worse than one that reports nothing, because the run goes red for the wrong reason.
 */
const dir = mkdtempSync(join(tmpdir(), "stall-summary-"));
const file = join(dir, "summary.md");

appendRunSummary("## Publish stall guard: STALL\n\n- Reason: nothing due\n", file);
appendRunSummary("- second line", file);

const written = readFileSync(file, "utf8");
assert.match(
  written,
  /## Publish stall guard: STALL/,
  "the verdict heading must reach the summary file",
);
assert.match(
  written,
  /- Reason: nothing due/,
  "the reason must reach the summary file, not just the heading",
);
assert.match(
  written,
  /- second line\n$/,
  "a second append must add a line rather than replace the file",
);

// Outside Actions there is no summary file, and that is not an error.
appendRunSummary("ignored when no file is provided", undefined);

// A path that cannot be written is swallowed: the verdict outranks the reporting of it.
appendRunSummary("cannot write", join(dir, "no-such-directory", "summary.md"));

console.log(
  "publish-stall-guard-summary: OK — the verdict reaches the run summary, and a failed write cannot take the guard down",
);
