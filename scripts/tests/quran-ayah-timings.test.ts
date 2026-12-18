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

const MAX_SECONDS = 30;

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
      assert.ok(window.durationSeconds >= 4, `surah ${surahId}:${window.fromAyah}-${window.toAyah} is under the floor`);
    }
    assert.equal(next, ordered.length + 1, `surah ${surahId} does not tile its own ayahs`);
  }
  console.log(`quran-ayah-timings: ${QURAN_AYAH_TIMINGS.size} chapters plan into ${films} films at ${MAX_SECONDS}s`);
}

main();
