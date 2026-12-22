import assert from "node:assert/strict";
import {
  QURAN_MIN_NARRATION_SECONDS,
  parseQuranSpanSourceId,
  parseQuranVerseSpan,
  quranSpanAyahClause,
  quranSpanFitsFloor,
  quranSpanLabel,
  quranSpanSourceId,
} from "../../src/features/videos/services/quran-verse-span";
import { measureMp3DurationSeconds, readMp3Frame, sumMeasuredSeconds } from "../../src/features/videos/services/audio-duration-probe";

// A span is whole ayahs. One long ayah is a span of one, two short ones are a span of two, and a
// third is added when the join has been measured and still falls under the one-minute floor. Four is
// refused rather than silently accepted.
assert.deepEqual(parseQuranVerseSpan({ surahId: 94, fromAyah: 5, toAyah: 5 }), { surahId: 94, fromAyah: 5, toAyah: 5 });
assert.deepEqual(parseQuranVerseSpan({ surahId: 94, fromAyah: 5, toAyah: 6 }), { surahId: 94, fromAyah: 5, toAyah: 6 });
assert.deepEqual(
  parseQuranVerseSpan({ surahId: 94, fromAyah: 5, toAyah: 7 }),
  { surahId: 94, fromAyah: 5, toAyah: 7 },
  "a third ayah is part of the automatic ceiling now, not an operator's exception",
);
assert.equal(parseQuranVerseSpan({ surahId: 94, fromAyah: 5, toAyah: 8 }), null, "four ayahs is past the ceiling");
// There is no acceptance path any more: the ceiling and the automatic limit are the same number, so a
// parameter that could never say yes was removed rather than left as a promise.
assert.equal(parseQuranVerseSpan({ surahId: 94, fromAyah: 5, toAyah: 8 }), null, "four is not a number that exists");
assert.equal(parseQuranVerseSpan({ surahId: 0, fromAyah: 1, toAyah: 1 }), null);
assert.equal(parseQuranVerseSpan({ surahId: 115, fromAyah: 1, toAyah: 1 }), null);
assert.equal(parseQuranVerseSpan({ surahId: 2, fromAyah: 6, toAyah: 5 }), null, "a backwards span is not a span");
assert.equal(parseQuranVerseSpan({ surahId: 2, fromAyah: 1.5, toAyah: 2 }), null);

// Source ids stay compatible: every saved video and collection entry that names one ayah
// keeps the id it already has.
assert.equal(quranSpanSourceId({ surahId: 94, fromAyah: 5, toAyah: 5 }), "quran:94:5");
assert.equal(quranSpanSourceId({ surahId: 94, fromAyah: 5, toAyah: 6 }), "quran:94:5-6");
assert.deepEqual(parseQuranSpanSourceId("quran:94:5"), { surahId: 94, fromAyah: 5, toAyah: 5 });
assert.deepEqual(parseQuranSpanSourceId("quran:94:5-6"), { surahId: 94, fromAyah: 5, toAyah: 6 });
assert.deepEqual(parseQuranSpanSourceId("quran:94:5-7"), { surahId: 94, fromAyah: 5, toAyah: 7 }, "a three-ayah id is a real span now");
assert.equal(parseQuranSpanSourceId("quran:94:5-8"), null, "a four-ayah id is past the ceiling");
assert.equal(parseQuranSpanSourceId("quran:94"), null);

// The label and the clause are Arabic prose a person reads, so their numbers are Arabic-Indic; the
// machine reference above keeps Latin digits. The label is asserted as the string it renders.
assert.equal(quranSpanLabel({ surahId: 94, fromAyah: 5, toAyah: 5 }, "الشرح"), "الشرح ٥");
assert.equal(quranSpanLabel({ surahId: 94, fromAyah: 5, toAyah: 6 }, "الشرح"), "الشرح ٥-٦");
assert.equal(quranSpanAyahClause({ surahId: 94, fromAyah: 5, toAyah: 5 }), "الآية ٥");
assert.equal(quranSpanAyahClause({ surahId: 94, fromAyah: 5, toAyah: 6 }), "الآية ٥ إلى ٦");

// The floor is judged on the measured recitation, and a span under it is refused with its
// length rather than padded or slowed; a third ayah is tried first, and a span still short at three
// is refused with its number.
const short = quranSpanFitsFloor(22.4);
assert.equal(short.ok, false);
assert.match(short.ok === false ? short.message : "", /22\.4/, "the refusal names the measured length");
assert.match(short.ok === false ? short.message : "", new RegExp(String(QURAN_MIN_NARRATION_SECONDS)));
assert.equal(quranSpanFitsFloor(QURAN_MIN_NARRATION_SECONDS).ok, true, "exactly one minute clears the floor");
assert.equal(quranSpanFitsFloor(34.2).ok, false, "thirty-four seconds is under the minute and is refused");
assert.equal(quranSpanFitsFloor(64.2).ok, true);
assert.equal(quranSpanFitsFloor(0).ok, false, "an unmeasured recitation is not a zero and does not pass");

// The probe measures frames, so a span's duration is the recitation's own length.
const frameLength = Math.floor(((1152 / 8) * 128000) / 44100);
const twoFrames = new Uint8Array(frameLength * 2);
for (let index = 0; index < 2; index += 1) {
  const offset = index * frameLength;
  twoFrames[offset] = 0xff;
  twoFrames[offset + 1] = 0xfb;
  twoFrames[offset + 2] = 0x90;
  twoFrames[offset + 3] = 0x64;
}
const frame = readMp3Frame(twoFrames, 0);
assert.equal(frame?.bitrateKbps, 128);
assert.equal(frame?.sampleRate, 44100);
assert.equal(measureMp3DurationSeconds(twoFrames), (1152 * 2) / 44100);
assert.equal(measureMp3DurationSeconds(new Uint8Array(0)), null, "no frames means unmeasured, never zero");
assert.equal(sumMeasuredSeconds([12.5, 19.9]), 32.4);
assert.equal(sumMeasuredSeconds([12.5, null]), null, "one unmeasured ayah makes the span unmeasured");

console.log("quran-verse-span: whole ayahs, compatible ids, labelled ranges, measured floor");
