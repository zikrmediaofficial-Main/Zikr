import assert from "node:assert/strict";
import {
  paginateCaptionText,
  planCaptionTimings,
  resolveVideoComposition,
} from "../../src/features/videos/services/video-composition";

const dimensions = { width: 1080, height: 1920 };
const categories = ["quran", "hadith", "dua", "adhkar", "story", "other"];
const profiles = categories.map((category) =>
  resolveVideoComposition({ category, seed: "same-seed", ...dimensions }),
);

assert.equal(new Set(profiles.map((profile) => profile.key)).size, categories.length);
assert.notEqual(profiles.find((profile) => profile.key === "quran")?.panelHeight, profiles.find((profile) => profile.key === "story")?.panelHeight);
assert.notEqual(profiles.find((profile) => profile.key === "hadith")?.bodyFontSize, profiles.find((profile) => profile.key === "dua")?.bodyFontSize);

const kids = resolveVideoComposition({
  category: "story",
  audience: "kids",
  seed: "kids-seed",
  ...dimensions,
});
assert.equal(kids.key, "kids");
assert.ok(kids.panelLeft > 0 && kids.panelPixelWidth < dimensions.width);
assert.ok(kids.panelTop > 0 && kids.panelPixelHeight < dimensions.height);
assert.ok(["center", "left-to-right", "right-to-left", "top-to-bottom", "bottom-to-top"].includes(kids.cameraPath));

const first = resolveVideoComposition({ category: "quran", seed: "stable-id", ...dimensions });
const retry = resolveVideoComposition({ category: "quran", seed: "stable-id", ...dimensions });
assert.equal(first.cameraPath, retry.cameraPath, "camera path must remain stable across retries");
assert.equal(first.panelLeft, retry.panelLeft, "layout variant must remain stable across retries");
assert.equal(first.captionStyle, retry.captionStyle, "caption treatment must remain stable across retries");
const variantSeeds = Array.from({ length: 24 }, (_, index) => `composition-variant-${index}`);
const variants = variantSeeds.map((seed) => resolveVideoComposition({ category: "story", seed, ...dimensions }));
assert.ok(new Set(variants.map((profile) => `${profile.panelLeft}:${profile.panelPixelWidth}:${profile.panelTop}:${profile.captionStyle}`)).size > 1, "different source IDs should receive more than one polished composition");
assert.ok(variants.every((profile) => profile.panelLeft >= 0 && profile.panelLeft + profile.panelPixelWidth <= dimensions.width), "composition panels must remain inside horizontal safe bounds");
assert.ok(variants.every((profile) => profile.panelTop >= 0 && profile.panelTop + profile.panelPixelHeight <= dimensions.height), "composition panels must remain inside vertical safe bounds");

const longStory = Array.from({ length: 450 }, (_, index) => `كلمة${index + 1}`).join(" ");
const longStoryPages = paginateCaptionText(longStory, 26, 3);
assert.ok(longStoryPages.length > 10, "long narrations must expand into all required caption pages");
const reconstructedLongStory = longStoryPages.join(" ").replace(/\\N/g, " ").replace(/\s+/g, " ").trim();
assert.equal(reconstructedLongStory, longStory, "caption pagination must not drop any spoken words");

const pages = [
  "الحمد لله رب العالمين\\Nالرحمن الرحيم",
  "مالك يوم الدين\\Nإياك نعبد وإياك نستعين.",
  "اهدنا الصراط المستقيم،\\Nصراط الذين أنعمت عليهم.",
];
const cues = planCaptionTimings(pages, 18);
assert.equal(cues.length, pages.length);
assert.equal(cues[0].text, pages[0]);
assert.ok(cues[0].start >= 0);
for (let index = 0; index < cues.length; index += 1) {
  assert.ok(cues[index].end > cues[index].start, "every cue must have a positive duration");
  if (index > 0) {
    assert.ok(cues[index].start >= cues[index - 1].end, "caption cues must never overlap");
  }
}
assert.ok(cues.at(-1)!.end <= 17.61, "captions must finish before the audio tail");

const denseCues = planCaptionTimings(Array.from({ length: 10 }, (_, index) => `مقطع ${index + 1} من النص الطويل.`), 8);
assert.equal(denseCues.length, 10);
assert.ok(denseCues.every((cue) => cue.end > cue.start));
assert.ok(denseCues.at(-1)!.end <= 7.61, "short audio must not produce captions beyond the track");

const zeroDurationCues = planCaptionTimings(["نص قصير"], 0);
assert.equal(zeroDurationCues.length, 1);
assert.ok(zeroDurationCues[0].end > zeroDurationCues[0].start);

assert.deepEqual(planCaptionTimings([], 20), []);

await import("./video-storyboard.test");
await import("./kids-video-production.test");
await import("./video-audio-policy.test");
console.log("Video composition and audio-aware caption timing tests passed.");

// Caption pages break at a phrase boundary when one fits, so a card never strands half a phrase.
// The case that found this: 4LAiZNmFFRM's card ended page one on "لَهُ الْمُلْكُ وَلَهُ" and page two
// opened on "الْحَمْدُ". The break now falls on the comma and the phrase stays whole.
const tawhidCard = "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ";
assert.deepEqual(
  paginateCaptionText(tawhidCard, 26, 3),
  [
    "لَا إِلَهَ إِلَّا اللَّهُ\\Nوَحْدَهُ لَا شَرِيكَ لَهُ،",
    "لَهُ الْمُلْكُ وَلَهُ\\Nالْحَمْدُ وَهُوَ عَلَى\\Nكُلِّ شَيْءٍ قَدِيرٌ",
  ],
  "a comma inside the page budget must end the page, not split the phrase",
);

// A comma inside the line budget ends the line, and the rest of the phrase moves down whole.
assert.deepEqual(
  paginateCaptionText("سبحان الله وبحمده، سبحان الله العظيم", 26, 1),
  ["سبحان الله وبحمده،", "سبحان الله العظيم"],
  "the line must end on the comma rather than at the next word boundary",
);

// With no punctuation in reach the old word-boundary behaviour is unchanged.
assert.deepEqual(
  paginateCaptionText("سبحان الله وبحمده سبحان الله العظيم", 20, 2),
  ["سبحان الله وبحمده\\Nسبحان الله العظيم"],
  "a caption with no break mark must still break at a word boundary",
);

// A single word longer than the page budget is drawn whole rather than dropped or looped on.
const oneLongWord = "كلمة".repeat(30);
const longWordPages = paginateCaptionText(oneLongWord, 12, 2);
assert.equal(longWordPages.join("").replace(/\\N/g, ""), oneLongWord, "an over-long word must be emitted whole");
assert.equal(longWordPages.length, 1, "an over-long single word must not be split across pages");

// No word is ever cut in half by either rule.
const everyWord = tawhidCard.split(" ");
const drawnWords = paginateCaptionText(tawhidCard, 26, 3).join(" ").replace(/\\N/g, " ").split(" ").filter(Boolean);
assert.deepEqual(drawnWords, everyWord, "pagination must never split a word or reorder the narration");
