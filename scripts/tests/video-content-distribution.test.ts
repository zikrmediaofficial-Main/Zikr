import assert from "node:assert/strict";
import { ALL_TYPE_VIDEO_MODES } from "../../scripts/jobs/template-video-automation";
import {
  AUTOMATED_VIDEO_MODE_SEQUENCE,
  resolveAutomatedVideoMode,
} from "../../src/features/videos/services/video-content-distribution";

assert.equal(AUTOMATED_VIDEO_MODE_SEQUENCE.length, 14);
const counts = new Map<number, number>();
for (let slot = 0; slot < 14; slot += 1) {
  const mode = resolveAutomatedVideoMode(slot);
  counts.set(mode, (counts.get(mode) ?? 0) + 1);
  assert.equal(resolveAutomatedVideoMode(slot + 14), mode);
}
assert.deepEqual(
  [...counts.entries()].sort((a, b) => a[0] - b[0]),
  [[0, 4], [1, 2], [2, 4], [3, 1], [4, 1], [5, 2]],
);
assert.throws(() => resolveAutomatedVideoMode(-1), RangeError);
assert.throws(() => resolveAutomatedVideoMode(1.5), RangeError);
// A batch must cover every type we ship, not only the rotating short-form mix.
const modes = new Set<number>(AUTOMATED_VIDEO_MODE_SEQUENCE);
for (const mode of modes) {
  assert.ok(ALL_TYPE_VIDEO_MODES.includes(mode as never), "every rotating mode must appear in an all-types batch");
}
assert.deepEqual([...ALL_TYPE_VIDEO_MODES], [0, 1, 2, 3, 4, 5], "an all-types batch covers Quran, Hadith, Dua, Adhkar, story and kids");

console.log("Video content distribution tests passed.");
