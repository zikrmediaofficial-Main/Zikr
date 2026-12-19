/**
 * A multi-ayah Quran film resolves to a source. Before this, the gate only understood
 * `quran:110:3` and refused `quran:110:1-3`, blaming the film's text for an id it never accepted.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildQuranSpanSource } from "../../src/features/videos/services/quran-span-source";

const timings = [
  { ayahNumber: 1, startMs: 0, endMs: 4200 },
  { ayahNumber: 2, startMs: 4200, endMs: 9100 },
  { ayahNumber: 3, startMs: 9100, endMs: 15000 },
];
const ayahs = [
  { ayah_number: 1, text_ar: "إِذَا جَاءَ نَصْرُ اللَّهِ", text_uthmani: "إِذَا جَاءَ نَصْرُ اللَّهِ" },
  { ayah_number: 2, text_ar: "وَرَأَيْتَ النَّاسَ", text_uthmani: "وَرَأَيْتَ النَّاسَ" },
];

const base = {
  surahNameAr: "النصر",
  timings,
  audioUrl: "https://audio.example/nasr.mp3",
  reciterNameAr: "تلاوة",
  reciterLicence: "CC0",
  baseUrl: "https://quran.com",
};

const span = buildQuranSpanSource({ ...base, span: { surahId: 110, fromAyah: 1, toAyah: 2 }, ayahs });
assert.equal(span.ok, true);
if (span.ok) {
  assert.equal(span.source.id, "quran:110:1-2", "the span keeps its own id");
  assert.equal(span.source.text, "إِذَا جَاءَ نَصْرُ اللَّهِ وَرَأَيْتَ النَّاسَ", "every ayah in the span is the film's text");
  assert.deepEqual(span.source.window, { fromAyah: 1, toAyah: 2 });
  assert.equal(span.source.audioStartMs, 0, "the cut starts at the first ayah");
  assert.equal(span.source.audioEndMs, 9100, "and ends at the last");
  assert.ok(span.source.cardText.includes("١-٢"), span.source.cardText);
  assert.ok(span.source.sourceLabel.includes("الآيات 1-2"), span.source.sourceLabel);
}

// A single-ayah span still works and names one ayah.
const single = buildQuranSpanSource({ ...base, span: { surahId: 110, fromAyah: 2, toAyah: 2 }, ayahs });
assert.equal(single.ok, true);
if (single.ok) {
  assert.equal(single.source.id, "quran:110:2");
  assert.equal(single.source.text, "وَرَأَيْتَ النَّاسَ");
  assert.equal(single.source.audioStartMs, 4200);
}

// Each refusal names itself, so the next reader is not sent looking for a text problem.
const missing = buildQuranSpanSource({ ...base, span: { surahId: 110, fromAyah: 1, toAyah: 3 }, ayahs });
assert.equal(missing.ok, false);
if (!missing.ok) {
  assert.equal(missing.reason, "ayahs-missing");
  assert.ok(missing.message.includes("quran:110:1-3"), missing.message);
}
const noAudio = buildQuranSpanSource({ ...base, audioUrl: null, span: { surahId: 110, fromAyah: 1, toAyah: 2 }, ayahs });
assert.equal(noAudio.ok, false);
if (!noAudio.ok) assert.equal(noAudio.reason, "no-audio");
const noTimings = buildQuranSpanSource({ ...base, timings: [], span: { surahId: 110, fromAyah: 1, toAyah: 2 }, ayahs });
assert.equal(noTimings.ok, false);
if (!noTimings.ok) assert.equal(noTimings.reason, "no-timings");

// And the gate must route spans here rather than falling through to the single-ayah regex.
const gate = readFileSync(join(process.cwd(), "src/features/videos/services/video-sources.ts"), "utf8");
assert.ok(gate.includes("buildQuranSpanSource"), "the source gate must resolve a span");
assert.ok(gate.includes("parseQuranSpanSourceId"), "using the parser that already understood the format");

console.log("quran-span-source: all checks passed");
