/**
 * The ayah splitter: it cuts only between ayahs, and it refuses rather than guessing a boundary.
 *
 * The point of the splitter is runway - a 90-second chapter becoming two or three ayah-sized films
 * roughly doubles it - and the point of these tests is that it cannot get that runway by cutting a
 * verse in half. Our bundled recordings have no ayah timings and no silence to detect, so the
 * dangerous version of this feature is the one that estimates. That version is refused here.
 */
import assert from "node:assert/strict";

import {
  QURAN_AYAH_TIMINGS,
  planQuranAyahWindows,
  quranAyahWindowCardText,
  type AyahTiming,
} from "../../src/features/videos/services/quran-ayah-windows";

const timing = (ayahNumber: number, startSeconds: number, endSeconds: number): AyahTiming => ({
  surahId: 105,
  ayahNumber,
  startMs: Math.round(startSeconds * 1000),
  endMs: Math.round(endSeconds * 1000),
});

// Surah 105 is five ayahs and 47.9 seconds of recording: a natural case for two films at 30.
const fil = [timing(1, 0, 6), timing(2, 6, 12), timing(3, 12, 20), timing(4, 20, 30), timing(5, 30, 47.8824)];

const planned = planQuranAyahWindows({
  surahId: 105,
  timings: fil,
  audioDurationSeconds: 47.8824,
  maxSeconds: 30,
});
assert.equal(planned.ok, true, planned.ok ? "" : planned.reason);
if (planned.ok) {
  assert.equal(planned.windows.length, 2, "47.9 seconds at a 30-second ceiling is two films");
  assert.deepEqual(planned.windows.map((w) => [w.fromAyah, w.toAyah]), [[1, 4], [5, 5]]);
  assert.ok(planned.windows.every((w) => w.durationSeconds <= 30), "no window exceeds the ceiling");
  // The windows tile the chapter exactly: no ayah dropped, none repeated, no time unaccounted.
  assert.equal(planned.windows[0].startMs, 0);
  assert.equal(planned.windows[planned.windows.length - 1].endMs, fil[fil.length - 1].endMs);
  for (let i = 1; i < planned.windows.length; i += 1) {
    assert.equal(planned.windows[i].startMs, planned.windows[i - 1].endMs, "windows meet at an ayah boundary");
  }
}

// --- the refusal that matters: an ayah longer than a whole film ---

const longAyah = [timing(1, 0, 5), timing(2, 5, 40), timing(3, 40, 47.8824)];
const refusedLong = planQuranAyahWindows({
  surahId: 105,
  timings: longAyah,
  audioDurationSeconds: 47.8824,
  maxSeconds: 30,
});
assert.equal(refusedLong.ok, false, "a 35-second ayah cannot be filmed under a 30-second ceiling");
if (!refusedLong.ok) {
  assert.match(refusedLong.reason, /105:2/, "the refusal names the ayah");
  assert.match(refusedLong.reason, /35\.0s/, "and the length it actually runs");
  assert.match(refusedLong.reason, /30\.0s/, "and the ceiling it cannot fit");
  assert.match(refusedLong.reason, /cannot be split inside the ayah/, "and says why it is not resolved by cutting");
}

// --- no timings means no split, not an estimate ---

const noTimings = planQuranAyahWindows({
  surahId: 105,
  timings: [],
  audioDurationSeconds: 47.8824,
  maxSeconds: 30,
});
assert.equal(noTimings.ok, false, "a chapter with no measured boundaries is not split");
if (!noTimings.ok) assert.match(noTimings.reason, /no ayah timings/);
// The repository now carries measured timings for the chapters that passed the alignment gate and the
// planner, so this is no longer "none". What still has to hold is that an entry is a whole chapter's
// boundaries and nothing else - a half-measured chapter is the thing that would be dangerous.
assert.ok(QURAN_AYAH_TIMINGS.size > 0, "the measured chapters are in the table");
for (const [surahId, timings] of QURAN_AYAH_TIMINGS) {
  assert.ok(timings.length > 0, `surah ${surahId} has an empty entry`);
  assert.equal(timings[0].surahId, surahId);
  assert.equal(timings[0].ayahNumber, 1, `surah ${surahId} does not start at ayah 1`);
}

// --- timings that do not describe the file are refused rather than trusted ---

assert.equal(
  planQuranAyahWindows({ surahId: 105, timings: [timing(2, 0, 47.8824)], audioDurationSeconds: 47.8824, maxSeconds: 30 }).ok,
  false,
  "a set that starts at ayah 2 would silently leave ayah 1 out",
);
assert.equal(
  planQuranAyahWindows({
    surahId: 105,
    timings: [timing(1, 0, 20), timing(2, 10, 47.8824)],
    audioDurationSeconds: 47.8824,
    maxSeconds: 30,
  }).ok,
  false,
  "overlapping ayahs are a data fault",
);
assert.equal(
  planQuranAyahWindows({ surahId: 105, timings: fil, audioDurationSeconds: 61.9, maxSeconds: 30 }).ok,
  false,
  "timings that end well before the file does describe a different recording",
);
assert.equal(
  planQuranAyahWindows({ surahId: 103, timings: fil, audioDurationSeconds: 47.8824, maxSeconds: 30 }).ok,
  false,
  "another surah's timings are not this surah's",
);

// A window under the floor is a rebalancing problem, and the planner now rebalances instead of
// refusing. Greedy packing leaves a 17.9-second tail here (ayah 1 fills the first film to 30), which
// is why this chapter used to be refused at a twenty-second floor. Every partition is searched, so the
// chapter plans as 20.0 + 27.9 - both windows clear the floor - and no window under the floor can come
// out of this function at all.
const floored = planQuranAyahWindows({
  surahId: 105,
  timings: fil,
  audioDurationSeconds: 47.8824,
  maxSeconds: 30,
  minSeconds: 20,
});
assert.equal(floored.ok, true, floored.ok ? "" : floored.reason);
if (floored.ok) {
  assert.deepEqual(floored.windows.map((w) => [w.fromAyah, w.toAyah]), [[1, 3], [4, 5]], "the tail is rebalanced, not refused");
  assert.ok(
    floored.windows.every((w) => w.durationSeconds >= 20 && w.durationSeconds <= 30),
    `every window clears the floor and the ceiling, got ${floored.windows.map((w) => w.durationSeconds).join(", ")}`,
  );
}

// The floor is a property of the output, not a check afterwards: when no split of the ayahs gives every
// film a length between the floor and the ceiling, the chapter is refused by name rather than planned
// with a fragment in it. Here 47.9 seconds cannot be covered by films of 20 to 22 seconds each.
const unsplittable = planQuranAyahWindows({
  surahId: 105,
  timings: fil,
  audioDurationSeconds: 47.8824,
  maxSeconds: 22,
  minSeconds: 20,
});
assert.equal(unsplittable.ok, false, "a chapter with no legal split is refused, not planned with a short window");
if (!unsplittable.ok) {
  assert.match(unsplittable.reason, /no split of its 5 ayahs/, "the refusal says the ayahs have no legal split");
  assert.match(unsplittable.reason, /20s floor/, "and names the floor it cannot meet");
}

// The same property over every measured chapter in the table: at the floor and ceiling the app ships,
// a planned film is never under the floor unless it is the chapter's only film (a short chapter that
// cannot be extended is a grouping decision, not a split one).
for (const [surahId, timings] of QURAN_AYAH_TIMINGS) {
  const plan = planQuranAyahWindows({ surahId, timings, audioDurationSeconds: timings[timings.length - 1].endMs / 1000 + 2, tailSeconds: 2, maxSeconds: 135, minSeconds: 60 });
  assert.equal(plan.ok, true, plan.ok ? "" : `surah ${surahId}: ${plan.reason}`);
  for (const window of plan.windows) {
    assert.ok(
      plan.windows.length === 1 || window.durationSeconds >= 60,
      `surah ${surahId} planned a ${window.durationSeconds.toFixed(1)}s film beside ${plan.windows.length - 1} others`,
    );
    assert.ok(window.durationSeconds <= 135, `surah ${surahId} planned a film over the ceiling`);
  }
}

// --- the card names the ayahs, because the surah alone no longer says enough ---

assert.equal(
  quranAyahWindowCardText({ surahNameAr: "الفيل", fromAyah: 1, toAyah: 4 }),
  "سورة الفيل، الآيات ١-٤",
  "a window's card carries its ayah range",
);
assert.equal(
  quranAyahWindowCardText({ surahNameAr: "الفيل", fromAyah: 5, toAyah: 5 }),
  "سورة الفيل، الآية ٥",
  "and a single-ayah window says ayah, not ayahs",
);
assert.doesNotMatch(
  quranAyahWindowCardText({ surahNameAr: "الفيل", fromAyah: 1, toAyah: 4 }),
  /[0-9]/,
  "the numbers are Arabic-Indic like the rest of the card",
);

console.log("quran ayah windows: cut between ayahs, refuse rather than estimate, and the card names the ayahs.");

// --- measured alignment on a real file, and the preamble it exposed ---
//
// These timings are not invented: they come from running forced alignment (faster-whisper, small,
// word timestamps) on public/audio/quran/105.mp3, 8.3 seconds of compute for 47.9 seconds of audio.
// The transcription itself is imperfect - «الرحيم» comes out «الرحين», «يجعل» comes out «يدعى» - but
// the boundaries are clean: every ayah is separated by a gap of 0.9 to 3.1 seconds, which is why the
// cut can be placed in the gap rather than at a word edge.
const measuredFil = [
  timing(1, 7.5, 14.72),
  timing(2, 16.24, 22.46),
  timing(3, 23.34, 29.24),
  timing(4, 32.36, 39.04),
  timing(5, 40.72, 45.34),
];
const measured = planQuranAyahWindows({
  surahId: 105,
  timings: measuredFil,
  audioDurationSeconds: 47.8824,
  maxSeconds: 30,
  preambleSeconds: 7.5,
  tailSeconds: 2.55,
});
assert.equal(measured.ok, true, measured.ok ? "" : measured.reason);
if (measured.ok) {
  assert.equal(measured.windows.length, 2, "47.9 measured seconds at a 30-second ceiling is two films");
  assert.deepEqual(measured.windows.map((w) => [w.fromAyah, w.toAyah]), [[1, 3], [4, 5]]);
  assert.equal(measured.windows[0].startMs, 0, "the first film carries the basmala the reciter opens with");
  assert.ok(measured.windows[0].durationSeconds <= 30 && measured.windows[1].durationSeconds <= 30);
  for (let i = 1; i < measured.windows.length; i += 1) {
    const gap: number = (measured.windows[i].startMs - measured.windows[i - 1].endMs) / 1000;
    assert.ok(gap >= 0.5, `the cut between films falls in a gap of at least half a second, got ${gap.toFixed(2)}s`);
  }
}

// The same timings without the declared preamble are refused, because ayah 1 would start 7.5 seconds
// into a file the timings claim to describe from the beginning.
assert.equal(
  planQuranAyahWindows({ surahId: 105, timings: measuredFil, audioDurationSeconds: 47.8824, maxSeconds: 30 }).ok,
  false,
  "a file whose first ayah starts after a basmala must say so, or the timings do not describe it",
);
