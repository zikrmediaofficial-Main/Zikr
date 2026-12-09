import assert from "node:assert/strict";
import {
  buildStoryEpisodeDraft,
  countWords,
  isStoryEpisodeDraftComplete,
  splitStoryBeats,
} from "../../src/features/videos/shows/story-to-episode";
import { HADY_SHOW } from "../../src/features/videos/shows/hady-show";

const story = {
  title: "الجار اللي زار في وقت متأخر",
  text: [
    "الراجل كان راجع متأخر من الشغل، ولقى جاره واقف على الباب بيحاول يفتح.",
    "سأله محتاج حاجة؟ قاله نسيت المفتاح جوه، والولاد لوحدهم.",
    "الراجل نزل معاه لحد ما جابوا المفتاح الاحتياطي من أخوه، ورجعوا البيت سليمين.",
    "من يومها بقى يخلي مفتاح احتياطي عند جاره، والاتنين بقوا يساعدوا بعض في أي حاجة.",
  ].join("\n\n"),
  sourceLabel: "قصة منشورة في مكتبة ذِكر",
  sourceUrl: "https://zikrmediaofficial.vercel.app/stories/jar-story",
};

const draft = buildStoryEpisodeDraft(story);

assert.equal(draft.title, story.title, "the episode keeps the story title");
assert.equal(draft.sourceLabel, story.sourceLabel);
assert.equal(draft.sourceUrl, story.sourceUrl);

// The story text is carried over verbatim: no rewriting, no invented wording.
const sourceParagraphs = story.text.split(/\n\s*\n/u).map((paragraph) => paragraph.trim());
assert.deepEqual(
  draft.parts.story.split("\n\n"),
  sourceParagraphs,
  "the story segment must carry the published story word for word",
);
assert.equal(
  countWords(draft.parts.story),
  sourceParagraphs.reduce((sum, paragraph) => sum + countWords(paragraph), 0),
  "splitting the story must not add or drop words",
);

// A person writes the host script: nothing is generated for the other segments.
for (const segment of HADY_SHOW.segments) {
  if (segment.id === "story") continue;
  assert.equal(draft.parts[segment.id], "", `${segment.id} must be left for the writer`);
  assert.ok(
    draft.warnings.some((warning) => warning.startsWith(segment.id)),
    `${segment.id} must be reported as still to write`,
  );
}

assert.equal(isStoryEpisodeDraftComplete(draft), false, "a draft with empty segments is not complete");

// Beat splitting keeps order and text, and never exceeds the requested count.
const beats = splitStoryBeats(story.text, 2);
assert.equal(beats.length, 2);
assert.equal(beats.join(" "), sourceParagraphs.join(" "), "beats must keep every word in order");
assert.deepEqual(splitStoryBeats("   "), [], "empty text produces no beats");
assert.deepEqual(splitStoryBeats("سطر واحد فقط"), ["سطر واحد فقط"]);

// Over-long stories are reported, not silently trimmed.
const longStory = buildStoryEpisodeDraft({
  ...story,
  text: Array.from({ length: 400 }, (_, index) => `كلمة${index}`).join(" "),
});
const storyBudget = HADY_SHOW.segments.find((segment) => segment.id === "story");
assert.ok(storyBudget);
assert.ok(
  longStory.warnings.some((warning) => warning.includes(String(storyBudget.maxWords))),
  "an over-long story must warn about the segment budget",
);
assert.equal(
  countWords(longStory.parts.story),
  400,
  "the draft keeps the full story so the writer can cut it, rather than cutting it automatically",
);

// A missing source is reported.
const noSource = buildStoryEpisodeDraft({ ...story, sourceLabel: "", sourceUrl: " " });
assert.ok(noSource.warnings.some((warning) => warning.includes("source")), "a missing source must be reported");

console.log("Story-to-episode draft tests passed.");
