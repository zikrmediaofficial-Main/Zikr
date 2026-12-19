/**
 * A source-locked film never narrates its own description, and the caption track is the card's string.
 *
 * On 2026-12-19T09:32:02Z the channel published JuOV5ssu4KA «سبحان الله وبحمده — مائة مرة». Its row
 * carried a title, a source and a grade and no text at all. Four steps, each individually reasonable,
 * put a film with no dhikr in it on the channel:
 *
 *   1. content.textAr was empty, so contentText() fell through to request.description;
 *   2. the adhkar branch's description is the template's boilerplate «فيديو آلي لذكر مأثور مع المصدر
 *      والدرجة المسجلة في مكتبة ذِكر.»;
 *   3. the card drew the empty text (a blank panel, measured at 0:05 of the published film);
 *   4. the TTS narrated the boilerplate, and YouTube - which had no uploaded caption track - wrote its
 *      own speech recognition of that narration, so the transcript said the boilerplate as well.
 *
 * These tests pin the two things that fix it: the fallback is refused for a source-locked film, and the
 * caption track is built from the card's string rather than from anything the recogniser hears.
 */

import assert from "node:assert/strict";
import { assertAdhkarCardText, findAdhkarCardTextProblem } from "../../src/features/videos/services/adhkar-card-text";
import { buildCaptionTrackVtt, planCaptionCues, vttTimestamp } from "../../src/features/social/services/youtube-caption-track";

const BOILERPLATE = "فيديو آلي لذكر مأثور مع المصدر والدرجة المسجلة في مكتبة ذِكر.";
const DHIKR = "سبحان الله وبحمده";
const SOURCE_LINE = "رياض الصالحين ١٤٥١ — رواه مسلم";

// 1. An empty card text is refused, and the refusal names the row it failed on.
for (const [label, text] of [["empty", ""], ["whitespace only", "   \n\t "]] as const) {
  assert.deepEqual(
    findAdhkarCardTextProblem(text),
    { code: "empty", match: "" },
    label + " card text must be a problem, not something to draw",
  );
  assert.throws(
    () => assertAdhkarCardText(text, "video-request-JuOV5ssu4KA"),
    /video-request-JuOV5ssu4KA/,
    "the refusal must name the row: " + label,
  );
}

// 2. The boilerplate itself is refused as card text, so a row that carries it cannot reach a render.
assert.notEqual(findAdhkarCardTextProblem(BOILERPLATE), null, "the template boilerplate is not the dhikr");

// 3. The caption track is the card's string, with the source line under it, and nothing else.
const vtt = buildCaptionTrackVtt({ text: DHIKR, sourceLine: SOURCE_LINE, durationSeconds: 10 });
assert.ok(vtt.startsWith("WEBVTT\n\n"), "a caption track starts with the WEBVTT header");
assert.ok(vtt.includes(DHIKR), "the track carries the dhikr itself");
assert.ok(vtt.includes(SOURCE_LINE), "the track carries the source line after it, not instead of it");
assert.ok(!vtt.includes(BOILERPLATE), "the track never carries the template boilerplate");
assert.ok(!/\d,\d{3}/.test(vtt), "WebVTT timestamps use a dot decimal; a comma is SRT and the API rejects it");

const cues = planCaptionCues({ text: DHIKR, sourceLine: SOURCE_LINE, durationSeconds: 10 });
assert.equal(cues.length, 2, "one cue for the dhikr and one for the source line");
assert.equal(cues[cues.length - 1].endSeconds, 10, "the last cue ends with the film");
for (let index = 1; index < cues.length; index += 1) {
  assert.ok(
    cues[index].startSeconds >= cues[index - 1].endSeconds - 0.001,
    "cues must not overlap",
  );
}

// 4. A row that does not know its runtime still gets a track rather than a guessed timestamp.
const unknownRuntime = planCaptionCues({ text: DHIKR, sourceLine: SOURCE_LINE, durationSeconds: 0 });
assert.equal(unknownRuntime.length, 1);
assert.ok(unknownRuntime[0].text.includes(DHIKR) && unknownRuntime[0].text.includes(SOURCE_LINE));

// 5. No text means no track at all - an empty caption is not a caption.
assert.equal(buildCaptionTrackVtt({ text: "  ", sourceLine: "", durationSeconds: 10 }), "");

// 6. Timestamps are zero-padded and carry a rounded millisecond into the next second.
assert.equal(vttTimestamp(0), "00:00:00.000");
assert.equal(vttTimestamp(9.9999), "00:00:10.000");
assert.equal(vttTimestamp(3661.5), "01:01:01.500");

// 7. A quran row that would draw its own label is refused at the render, not only at the seeder.
//    Five films published showing «سورة الماعون، الآيات ١-٧» twice and no ayah, because every refusal
//    lived in the seeding path and a row written by any other door reached the render unguarded.
import { resolveQuranFilmBody } from "../../src/features/videos/services/quran-film-body";
const quranLabel = resolveQuranFilmBody({
  surahId: 107,
  cardText: "سورة الماعون — الآيات ١-٧",
  bodyText: "سورة الماعون، الآيات ١-٧",
  ayahs: [],
});
assert.equal(quranLabel.ok, false, "a quran row carrying its label and no ayahs must be refused");
const quranGood = resolveQuranFilmBody({
  surahId: 107,
  cardText: "سورة الماعون — الآيات ١-٧",
  bodyText: "أَرَءَيْتَ ٱلَّذِى يُكَذِّبُ بِٱلدِّينِ",
  ayahs: [{ ayahNumber: 1, text: "أَرَءَيْتَ ٱلَّذِى يُكَذِّبُ بِٱلدِّينِ" }],
});
assert.equal(quranGood.ok, true, "a quran row with its verse must still render");

console.log("source-locked narration and caption track: ok");
