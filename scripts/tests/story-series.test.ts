import assert from "node:assert/strict";
import { planNextStoryEpisode, planStoryEpisode, type EpisodePlan } from "../../src/features/videos/services/story-series";

// The refusal reason of a plan that must have been refused, without re-narrowing what the assertions above
// already narrowed: the alternative is a cast that would hide a plan that was actually fine.
const reasonOf = (plan: EpisodePlan) => (plan.ok ? "" : plan.reasonAr);
// assert.equal(x.ok, true) narrows x.ok for the compiler, which leaves the throw-branch with a `never`.
// This reads the episode or reports the refusal, so the test says what it means in one line.
const episodeOf = (plan: EpisodePlan) => {
  if (!plan.ok) throw new Error(plan.reasonAr);
  return plan.episode;
};

// A story is a series because the span is the story. These tests hold the two rules that make a series
// honest: an episode never skips a verse, and the episode ends where the slot ends.

import { NARRATION_WORDS_PER_MINUTE } from "../../src/features/videos/services/programme-beats";

const words = (n: number) => Array.from({ length: n }, (_, index) => `كلمة${index + 1}`).join(" ");
// The slot is built from the rate rather than from a remembered one: it holds two of the five
// verses (20 words) whatever the programme's narration rate is, so the case stays a case. The
// fixture said "90 words a minute, so a 30-second slot holds about 45 words" and the rate moved to
// 120, which made 30 seconds hold the whole span and the split disappear.
const TWO_VERSE_SECONDS = Math.max(1, Math.floor((20 / NARRATION_WORDS_PER_MINUTE) * 60));
const verses = [
  { ayah: 4, text: words(10) },
  { ayah: 5, text: words(10) },
  { ayah: 6, text: words(10) },
  { ayah: 7, text: words(10) },
  { ayah: 8, text: words(10) },
];

const span = { surah: 12, fromAyah: 4, toAyah: 8 };

const first = episodeOf(planStoryEpisode({ span, cursorAyah: 4, verses, targetSeconds: TWO_VERSE_SECONDS, surahName: "يوسف" }));
assert.equal(first.fromAyah, 4, "an episode starts at the cursor");
assert.ok(first.toAyah < 8, "an episode stops inside the span rather than narrating all of it");
assert.ok(first.estimatedSeconds <= TWO_VERSE_SECONDS, `the slice fits the slot (${first.estimatedSeconds}s of ${TWO_VERSE_SECONDS}s)`);
assert.equal(first.nextAyah, first.toAyah + 1, "the next episode starts at the following verse");
assert.match(first.caption, /سورة يوسف/, "the caption names the surah");
assert.match(first.caption, /من 8/, "the caption says how far the story goes, so a part reads as a part");

// Walking the series to the end: contiguous, no verse lost, and the last episode says the span is
// finished. It is a walk rather than "the second one ends it" because how many episodes a span takes
// is a consequence of the slot and the rate, and both move.
const walked: number[] = [first.toAyah];
let cursorAyah: number | null = first.nextAyah;
while (cursorAyah !== null) {
  const next = episodeOf(
    planStoryEpisode({ span, cursorAyah, verses, targetSeconds: TWO_VERSE_SECONDS, surahName: "يوسف" }),
  );
  assert.equal(next.fromAyah, cursorAyah, "episodes are contiguous, never overlapping");
  assert.ok(next.toAyah > cursorAyah - 1, "every episode advances");
  walked.push(next.toAyah);
  cursorAyah = next.nextAyah;
}
assert.equal(walked[walked.length - 1], 8, "the last episode reaches the end of the span");
assert.ok(
  walked.every((to, index) => index === 0 || to > walked[index - 1]),
  `each episode ends past the one before it, so no verse is skipped (${walked.join(",")})`,
);

// A gap in what the corpus returned is refused, not narrated as a shorter episode: a hole in the middle of
// a story is invisible to whoever watches it.
const gapped = planStoryEpisode({
  span,
  cursorAyah: 4,
  verses: [verses[0], verses[1], verses[3], verses[4]],
  targetSeconds: 30,
});
assert.equal(gapped.ok, false);
assert.match(reasonOf(gapped), /ثقب/);

// A verse longer than the whole slot is its own episode rather than a cut, and the caption still names the
// range the episode carries.
const long = episodeOf(planStoryEpisode({
  span: { surah: 12, fromAyah: 4, toAyah: 5 },
  cursorAyah: 4,
  verses: [{ ayah: 4, text: words(200) }, { ayah: 5, text: words(10) }],
  targetSeconds: 18,
}));
assert.equal(long.ayahCount, 1, "one over-long verse is the whole episode");
assert.ok(long.estimatedSeconds > 18, "it is over the slot and that is recorded, not hidden");
assert.match(long.caption, /الآيات 4 من 5/);

// A cursor past the end is refused by name rather than restarting the series from verse one.
const done = planStoryEpisode({ span, cursorAyah: 9, verses, targetSeconds: TWO_VERSE_SECONDS });
assert.equal(done.ok, false);
assert.match(reasonOf(done), /انتهى/);

// A cursor below the span is clamped to the span's first verse: the series never starts before its story.
const clamped = episodeOf(planStoryEpisode({ span, cursorAyah: 3, verses, targetSeconds: TWO_VERSE_SECONDS }));
assert.equal(clamped.fromAyah, 4, "a cursor before the span starts at the span");

// A cursor whose verse the corpus does not have is refused: an episode cannot start from nothing.
const missing = planStoryEpisode({
  span,
  cursorAyah: 6,
  verses: [verses[0], verses[1], verses[3], verses[4]],
  targetSeconds: 30,
});
assert.equal(missing.ok, false);
assert.match(reasonOf(missing), /لا توجد آية/);

console.log("story series: contiguous episodes, a cursor that advances, gaps and overshoots refused.");

// The cursor comes from the published episodes themselves: the next episode starts after the last one that
// actually published, and its number is the count plus one. A store that moved without a publish would make
// the same episode forever, which is why there is no store.
const next = planNextStoryEpisode({ span, published: { state: "published", episodes: [{ fromAyah: 4, toAyah: 5, episode: 1 }] }, verses, targetSeconds: TWO_VERSE_SECONDS });
assert.equal(next.ok, true);
assert.deepEqual(next.cursor, { state: "some", nextAyah: 6 }, "the cursor starts after the last published verse");
assert.equal(next.episodeNumber, 2, "the episode number is one past the highest number recorded");
assert.equal(next.ok ? next.episode.fromAyah : 0, 6);

// Nothing published yet is its own state, and it starts at the first verse of the span rather than at zero.
const fresh = planNextStoryEpisode({ span, published: { state: "none" }, verses, targetSeconds: TWO_VERSE_SECONDS });
assert.equal(fresh.ok, true);
assert.deepEqual(fresh.cursor, { state: "none" }, "an unstarted series says so instead of reporting verse 0");
assert.equal(fresh.ok ? fresh.episode.fromAyah : 0, 4);
assert.equal(fresh.episodeNumber, 1);

// The written number wins over the count: a deleted or re-published row must not make the series renumber
// itself, because the number on the caption is what a viewer navigates by.
const afterDelete = planNextStoryEpisode({
  span,
  published: { state: "published", episodes: [{ fromAyah: 4, toAyah: 4, episode: 3 }] },
  verses,
  targetSeconds: 30,
});
assert.equal(afterDelete.ok, true);
assert.equal(afterDelete.episodeNumber, 4, "one row numbered 3 means the next is 4, not 2");

// A published episode outside the span means the record and the entry disagree, and that is refused rather
// than guessed at: guessing puts a hole in the series.
const outside = planNextStoryEpisode({ span, published: { state: "published", episodes: [{ fromAyah: 2, toAyah: 3 }] }, verses, targetSeconds: TWO_VERSE_SECONDS });
assert.equal(outside.ok, false);
assert.match(reasonOf(outside), /خارج النطاق/);

console.log("story series: the cursor is derived from published episodes, and a record that disagrees is refused.");
