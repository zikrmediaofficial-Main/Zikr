/**
 * The measured timings, planned the way the worker will plan them.
 *
 * Every chapter in QURAN_AYAH_TIMINGS was measured from the file we play and passed the alignment gate.
 * What is left to check is that the splitter can actually cut each one at the ceiling: windows that tile
 * the chapter, none of them under the floor, and none of them cutting inside an ayah. A chapter whose
 * timings cannot be planned is a chapter that should not have an entry, so this test is the last gate
 * before the worker is allowed to use them.
 */
import assert from "node:assert/strict";

import {
  QURAN_AYAH_TIMINGS,
  QURAN_AYAH_TIMING_TAIL_SECONDS,
  planQuranAyahWindows,
} from "../../src/features/videos/services/quran-ayah-windows";
import { QURAN_MIN_NARRATION_SECONDS } from "../../src/features/videos/services/quran-verse-span";
import { MEDIA_MAX_DURATION_SECONDS } from "../../src/features/videos/services/video-frame-diversity";

// The envelope the worker actually plans in, not a number typed here. It was 30 - the shorts
// envelope - and at a one-minute floor that plans films of 28 seconds, every one under the floor.
const MAX_SECONDS = MEDIA_MAX_DURATION_SECONDS;
const MIN_SECONDS = QURAN_MIN_NARRATION_SECONDS;

function main() {
  assert.ok(QURAN_AYAH_TIMINGS.size > 0, "at least one chapter has measured timings");
  let films = 0;
  for (const [surahId, timings] of QURAN_AYAH_TIMINGS) {
    const tail = QURAN_AYAH_TIMING_TAIL_SECONDS.get(surahId);
    assert.ok(tail !== undefined, `surah ${surahId} has timings but no declared tail`);
    const ordered = [...timings].sort((a, b) => a.ayahNumber - b.ayahNumber);
    assert.equal(ordered[0].ayahNumber, 1, `surah ${surahId} does not start at ayah 1`);
    assert.equal(ordered[0].startMs, 0, `surah ${surahId} does not start at the head of the file`);
    for (const [index, timing] of ordered.entries()) {
      assert.equal(timing.ayahNumber, index + 1, `surah ${surahId} skips an ayah`);
      assert.ok(timing.endMs > timing.startMs, `ayah ${surahId}:${timing.ayahNumber} has no span`);
      if (index > 0) assert.ok(timing.startMs >= ordered[index - 1].endMs, `ayah ${surahId}:${timing.ayahNumber} overlaps`);
    }
    const audioDurationSeconds = (ordered[ordered.length - 1].endMs / 1000) + tail!;
    const plan = planQuranAyahWindows({
      surahId,
      timings: ordered,
      audioDurationSeconds,
      maxSeconds: MAX_SECONDS,
      minSeconds: MIN_SECONDS,
      preambleSeconds: 0,
      tailSeconds: tail,
    });
    assert.equal(plan.ok, true, plan.ok ? "" : `surah ${surahId}: ${plan.reason}`);
    if (!plan.ok) continue;
    films += plan.windows.length;
    let next = 1;
    for (const window of plan.windows) {
      assert.equal(window.fromAyah, next, `surah ${surahId} leaves a gap or repeats an ayah`);
      next = window.toAyah + 1;
      assert.ok(window.durationSeconds <= MAX_SECONDS, `surah ${surahId}:${window.fromAyah}-${window.toAyah} is over the ceiling`);
      // A chapter shorter than the floor is one film and nothing can be done about that here; a
      // chapter split into several films never has one under the floor, which is the planner's job.
      assert.ok(
        plan.windows.length === 1 || window.durationSeconds >= MIN_SECONDS,
        `surah ${surahId}:${window.fromAyah}-${window.toAyah} is under the floor beside ${plan.windows.length - 1} other films`,
      );
    }
    assert.equal(next, ordered.length + 1, `surah ${surahId} does not tile its own ayahs`);
  }
  console.log(`quran-ayah-timings: ${QURAN_AYAH_TIMINGS.size} chapters plan into ${films} films between ${MIN_SECONDS}s and ${MAX_SECONDS}s`);
}

main();
