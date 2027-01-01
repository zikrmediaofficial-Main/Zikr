import assert from "node:assert/strict";
import { CAPTION_MAX_CHARS, fitCaptionLines } from "../../src/features/social/services/caption-fit";
import { buildVerseCaption, buildVerseCaptionParts } from "../../src/features/social/services/verse-caption";

// The cap is ours, not his. He never gave a number: what he asked for on 20 December is that the caption
// carries the website link, the install link, the licence where there is one and the clip's title. The cap
// governs the optional lines only, and these assertions hold it to that.
assert.equal(CAPTION_MAX_CHARS, 200, "the cap we apply to the optional lines");

// The row this was measured on: social_publish_queue 2026-12-20, the سورة النصر film (dveP9z_NNuI),
// whose published description is 514 characters over ten lines.
const verseInput = {
  verseText: "آية بنقراها كتير، وفي معناها حاجة تستاهل التأمل.",
  reflection: "سورة النصر، الآيات ١-٢ من مصحف ذِكر، بصوت عاقب عزيز.",
  surahName: "النصر",
  ayahNumber: "١-٢",
  publicPath: "/quran/110",
  canonicalOrigin: "https://zikrmediaofficial.dpdns.org",
  reciterNameAr: "عاقب عزيز",
  licenceLine: "التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: عاقب عزيز",
};
const parts = buildVerseCaptionParts(verseInput);
assert.match(parts.caption, /https:\/\/zikrmediaofficial\.dpdns\.org\/quran\/110/, "the site link is in the caption, whatever the cap");
assert.match(parts.caption, /Quran Foundation/, "the licence the row carries is in the caption");
const withLicence = buildVerseCaptionParts({
  ...verseInput,
  title: "سورة النصر — آية اليوم",
  appDownloadLine: "نزّل تطبيق ذِكر لأندرويد: https://zikrmediaofficial.dpdns.org/api/download/android",
  licenceLine: "التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: عاقب عزيز",
});
assert.match(withLicence.caption, /سورة النصر — آية اليوم/, "the clip's title is in the caption");
assert.match(withLicence.caption, /api\/download\/android/, "the install link is in the caption");
assert.match(withLicence.caption, /Quran Foundation/, "and the licence, when the row has one to name");
for (const line of withLicence.caption.split("\n\n")) {
  assert.ok(withLicence.description.includes(line), "every caption line is in the description whole");
}
assert.equal(parts.description, buildVerseCaption(verseInput), "the description is the full text, unchanged");
assert.ok(parts.description.length > CAPTION_MAX_CHARS, "and the full text is longer than the cap, which is the point");

// A caption is never cut mid-line: every line in it appears whole in the description.
for (const line of parts.caption.split("\n\n")) {
  assert.ok(parts.description.includes(line), "each caption line appears whole in the description");
}

// Whole lines, not characters: a line that does not fit moves, and the next line does not jump the queue.
const fitted = fitCaptionLines(["a".repeat(150), "b".repeat(60), "c".repeat(10)], { maxChars: 200 });
assert.equal(
  fitted.caption,
  "a".repeat(150),
  "the first line that does not fit ends the caption: a later short line cannot jump the queue",
);
assert.equal(fitted.description, ["a".repeat(150), "b".repeat(60), "c".repeat(10)].join("\n\n"), "the description keeps everything");

// The boundary is inclusive, and the separator counts.
const exactly = fitCaptionLines(["x".repeat(200)], { maxChars: 200 });
assert.equal(exactly.caption.length, 200, "exactly the cap fits");
const over = fitCaptionLines(["x".repeat(201)], { maxChars: 200 });
assert.equal(over.caption, "", "one character over does not fit, and nothing is sliced");
assert.equal(over.description.length, 201, "and the whole line is in the description");

// Two lines that fit together only without the separator.
const joined = fitCaptionLines(["y".repeat(100), "z".repeat(98)], { maxChars: 200 });
assert.equal(joined.caption, "y".repeat(100) + "\n\n" + "z".repeat(98), "100 + 2 + 98 is exactly 200");
const tooLong = fitCaptionLines(["y".repeat(100), "z".repeat(99)], { maxChars: 200 });
assert.equal(tooLong.caption, "y".repeat(100), "101 + 2 + 99 is 201, so the second line moves");

// A line reserved for the description never appears in the caption, even when it would fit.
const reserved = fitCaptionLines(["short line", "CREDIT LINE"], { maxChars: 200, descriptionOnly: ["CREDIT LINE"] });
assert.equal(reserved.caption, "short line", "the reserved line is not caption material");
assert.equal(reserved.description, "short line\n\nCREDIT LINE", "and it is still in the description");

// An empty list is an empty caption rather than a crash.
assert.deepEqual(fitCaptionLines([], {}), { caption: "", description: "" }, "no lines, no caption");
