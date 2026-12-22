import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nextVideoWorkerWindow, retryAtNextWorkerWindow } from "../../src/features/videos/services/retry-window";

// Cairo is UTC+2 in December. 04:06Z is 06:06 Cairo: the next six-hour boundary is 12:00 Cairo,
// which is 10:00Z, plus the five-minute grace.
const backoff = new Date("2026-12-19T04:06:00Z");
const window = nextVideoWorkerWindow(backoff);
assert.equal(window.toISOString(), "2026-12-19T10:05:00.000Z", window.toISOString());

// A time just before a boundary rounds to that boundary, not past it.
assert.equal(nextVideoWorkerWindow(new Date("2026-12-19T03:50:00Z")).toISOString(), "2026-12-19T04:05:00.000Z");
// A time exactly on a boundary rolls to the next one.
assert.equal(nextVideoWorkerWindow(new Date("2026-12-19T04:00:00Z")).toISOString(), "2026-12-19T10:05:00.000Z");
// The helper never returns a time earlier than the backoff it was given.
assert.ok(retryAtNextWorkerWindow(backoff).getTime() > backoff.getTime());

// Every retry site must round, so no row can carry a time that reads as overdue while nothing is
// due to run it. There are three: the render failure, the social-handoff recovery, and the
// auto-approval refusal (which retries a refused film at the same gate, bounded at three).
const seeder = readFileSync(join(process.cwd(), "scripts/jobs/template-video-automation.ts"), "utf8");
assert.equal(
  (seeder.match(/retryAtNextWorkerWindow\(/g) ?? []).length,
  3,
  "every retry path must round to a window: the render failure, the social-handoff recovery and the auto-approval refusal"
);

console.log("retry-window: all checks passed");
