import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildVideoFilmSpec,
  filmSpecReviewLine,
  timingsAreMonotonic,
} from "../../src/features/videos/services/video-film-spec";

const quran = buildVideoFilmSpec({
  id: "req-1",
  category: "quran",
  title: "سورة الضحى — الآية ٥",
  content: {
    sourceId: "quran:93:5",
    textAr: "فَإِنَّ مَعَ الْعُسْرِ يُسْرًا",
    reciterNameAr: "محمود خليل الحصري",
    templateAssetKey: "dawn",
    palette: "gold",
    durationSeconds: 32.4,
    audience: "general",
  },
});

assert.equal(quran.sourceId, "quran:93:5");
assert.equal(quran.category, "quran");
assert.equal(quran.voice, "محمود خليل الحصري");
assert.equal(quran.template, "dawn");
assert.equal(quran.palette, "gold");
assert.equal(quran.durationSeconds, 32, "duration is rounded to whole seconds");
assert.equal(quran.wordCount, 4);
assert.equal(quran.timingSource, "none", "no word timings means no timing claim");
assert.equal(quran.audience, "general");
assert.ok(filmSpecReviewLine(quran).includes("quran:93:5"));
assert.ok(filmSpecReviewLine(quran).includes("بلا توقيت"));

// Aligned word timings are carried through and reported as alignment.
const aligned = buildVideoFilmSpec({
  id: "req-2",
  category: "quran",
  content: {
    sourceId: "quran:2:255",
    textAr: "اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ",
    timingSource: "alignment",
    wordTimings: [
      { text: "اللَّهُ", startMs: 0, endMs: 600 },
      { text: "لَا", startMs: 600, endMs: 800 },
      { text: "إِلَٰهَ", startMs: 800, endMs: 1200 },
      { text: "إِلَّا", startMs: 1200, endMs: 1500 },
      { text: "هُوَ", startMs: 1500, endMs: 1900 },
    ],
  },
});
assert.equal(aligned.timingSource, "alignment");
assert.equal(aligned.words.length, 5);
assert.ok(timingsAreMonotonic(aligned.words));
assert.ok(filmSpecReviewLine(aligned).includes("توقيت محاذاة"));

// Overlapping timings are detected rather than silently accepted.
assert.equal(
  timingsAreMonotonic([
    { text: "a", startMs: 0, endMs: 900 },
    { text: "b", startMs: 500, endMs: 1200 },
  ]),
  false,
);

// Unlabelled timings are proportional, and malformed rows are dropped.
const partial = buildVideoFilmSpec({
  id: "req-3",
  category: "dua",
  content: {
    textAr: "اللهم إني أسألك",
    wordTimings: [
      { text: "اللهم", startMs: 0, endMs: 400 },
      { text: "إني", startMs: 400, endMs: 700 },
      { text: "", startMs: 700, endMs: 900 },
      { text: "أسألك", startMs: 900, endMs: 1200 },
    ],
  },
});
assert.equal(partial.timingSource, "proportional");
assert.equal(partial.words.length, 3, "a row with no text is dropped");
assert.equal(partial.voice, "", "a film with no declared voice says so rather than guessing");
assert.ok(filmSpecReviewLine(partial).includes("بلا صوت"));

// An empty request produces a readable, honest spec instead of throwing.
const empty = buildVideoFilmSpec({});
assert.equal(empty.sourceId, "");
assert.equal(empty.durationSeconds, 0);
assert.equal(empty.wordCount, 0);
assert.ok(filmSpecReviewLine(empty).includes("بلا مصدر"));


// The spec is written forward on the catalog row when the film is made, and the
// retention job reads it from there. A worker that builds it later from a request
// that may have changed is not a record, so the write is asserted here.
const workerSource = readFileSync(new URL("../jobs/template-video-automation.ts", import.meta.url), "utf8");
assert.ok(
  workerSource.includes("videoSpec: buildVideoFilmSpec({"),
  "the worker must persist the film spec on the catalog row at creation",
);
assert.ok(
  workerSource.indexOf("videoSpec: buildVideoFilmSpec({") < workerSource.indexOf("quality: {\n      passed: true"),
  "the spec must be part of the catalog metadata written with the film",
);
const retentionJob = readFileSync(new URL("../jobs/purge-generated-video-masters.mjs", import.meta.url), "utf8");
assert.ok(
  retentionJob.includes("metadata.videoSpec") && retentionJob.includes("rebuildRecordFrom(spec)"),
  "the retention job must read the persisted spec rather than the raw metadata",
);

console.log("Film spec contract passed: one record per film, readable before render, honest about missing timing.");
