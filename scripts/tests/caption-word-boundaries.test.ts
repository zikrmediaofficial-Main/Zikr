import assert from "node:assert/strict";
import { normalise } from "../../src/features/quran/utils/quran-tokenise.mjs";
import { buildVerifiedVideoCaptionTrack } from "../../src/features/videos/services/video-audio-policy";
import { paginateCaptionText } from "../../src/features/videos/services/video-composition";
import { buildQuranVideoTitle } from "../../src/features/videos/services/video-seo";

// 2:2 carries two standalone pause marks, which is exactly the case that produced a bare mark
// on a line, and a title head ending on one.
const BAQARAH_2 = "ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ";
const squashed = (value: string) => value.replace(/\s+/gu, " ").trim();

// Rule: a line may not begin with a mark, and pagination may not lose or add a character. The
// mark belongs to the word before it, so the text survives and the break stays on a word.
const pages = paginateCaptionText(BAQARAH_2, 12, 2);
assert.ok(pages.length > 1, "the fixture must be narrow enough to break");
for (const page of pages) {
  for (const line of page.split("\\N")) {
    const first = line.trim().split(/\s+/u)[0];
    assert.notEqual(
      normalise(first),
      "",
      `a line may not start with a bare mark: ${line}`
    );
  }
}
assert.equal(
  squashed(pages.join(" ").replace(/\\N/g, " ")),
  squashed(BAQARAH_2),
  "pagination must preserve the ayah exactly"
);

// Rule: the title head is words, so it never ends on a bare mark and never counts one as a word.
const title = buildQuranVideoTitle({
  surahName: "البقرة",
  surahId: 2,
  ayahNumber: 2,
  ayahText: BAQARAH_2,
});
assert.ok(title.length <= 100, "the title must fit YouTube's limit");
const head = title.split(" | ")[1];
assert.ok(head, "the title must carry a head");
const headWords = head.replace(/…$/u, "").trim().split(/\s+/u);
assert.equal(headWords.length, 5, "the head must be five words");
for (const word of headWords) {
  assert.notEqual(
    normalise(word),
    "",
    `a bare mark reached the title: ${word}`
  );
}

// Rule: the caption track accepts the ayah, and its cues carry the text back unchanged, marks
// and all, so the render holds the same characters that were approved.
const track = buildVerifiedVideoCaptionTrack({
  approvedText: BAQARAH_2,
  audioDurationSeconds: 6,
  composition: { lineChars: 12, linesPerPage: 2 },
});
assert.ok(track.cues.length > 0, "the track must have cues");
assert.equal(
  squashed(
    track.cues
      .map(cue => cue.text)
      .join(" ")
      .replace(/\\N/g, " ")
  ),
  squashed(BAQARAH_2),
  "the cues must carry the approved text unchanged"
);
assert.ok(
  track.cues.every(cue => cue.end > cue.start),
  "every cue must have a positive duration"
);

console.log(
  `caption word boundaries: rules hold, ${pages.length} pages, ${track.cues.length} cues`
);
