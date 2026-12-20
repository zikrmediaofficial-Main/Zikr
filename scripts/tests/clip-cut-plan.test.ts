import assert from "node:assert/strict";

import { planFilmClipCuts, snapToSilence } from "../../src/features/videos/services/clip-cut-plan";
import { buildClipCaption, planFilmClipRequests } from "../../src/features/videos/services/film-clip-hook";
import { resolveClipPublishAllowance } from "../../src/features/social/services/video-clip-publish-pacing";
import type { QuranFilmAyah } from "../../src/features/videos/services/quran-ayah-pages";

// ---------------------------------------------------------------- the trial film, as measured

// سورة الجمعة, 285.87 s, 13 cards. These are the card changes the trial measured on the text layer, and the
// page plan the renderer built for it: eleven ayahs, with ayah 5 drawn over three pages.
const TRIAL_CARD_CHANGES = [0.4, 18.47, 53.73, 68.27, 82.73, 98.1, 113.03, 121.6, 147.97, 165.47, 195.23, 228.37, 253.5, 285.73];
const TRIAL_UNIT_CARDS = [1, 1, 1, 1, 3, 1, 1, 1, 1, 1, 1];
const TRIAL_DURATION = 285.87;

/** A film whose audio is loud except for a short dip at every card change. */
function envelopeWithDipsAt(times: readonly number[], durationSeconds: number, dipSeconds = 0.4): number[] {
  const windows = Math.ceil(durationSeconds / 0.02);
  const envelope = new Array(windows).fill(4200);
  for (const time of times) {
    const from = Math.max(0, Math.round((time - dipSeconds / 2) / 0.02));
    const to = Math.min(windows - 1, Math.round((time + dipSeconds / 2) / 0.02));
    for (let index = from; index <= to; index += 1) envelope[index] = 40;
  }
  return envelope;
}

const trialPlan = planFilmClipCuts({
  durationSeconds: TRIAL_DURATION,
  cardChangesSeconds: TRIAL_CARD_CHANGES,
  envelope: envelopeWithDipsAt(TRIAL_CARD_CHANGES, TRIAL_DURATION),
  unitCardCounts: TRIAL_UNIT_CARDS,
});

assert.equal(trialPlan.refusals.length, 0, "the trial film cuts into clips with nothing refused");
assert.equal(trialPlan.clips.length, 11, "one clip per ayah: eleven, as the trial produced");
assert.equal(trialPlan.clips[0].startSeconds, 0, "the first clip starts at the film's own start");
assert.equal(trialPlan.clips[0].firstCard, 1, "and carries card 1");
assert.equal(trialPlan.clips[4].firstCard, 5, "ayah 5 opens on card 5");
assert.equal(trialPlan.clips[5].firstCard, 8, "and ayah 6 opens on card 8, because ayah 5 is three cards");
for (const clip of trialPlan.clips) {
  assert.ok(
    Math.abs(clip.driftSeconds) <= 1,
    "cut for unit " + (clip.unitIndex + 1) + " sits " + clip.driftSeconds + " s from its card change, inside the one second the ear allows",
  );
}
assert.ok(trialPlan.clips.every((clip) => clip.durationSeconds >= 14 && clip.durationSeconds <= 40), "every clip is 14 to 40 s");

// ---------------------------------------------------------------- the rules around a cut

// A cut never moves further than the clamp, even when the silence is somewhere else entirely.
const farSilence = new Array(500).fill(4000);
for (let index = 40; index < 60; index += 1) farSilence[index] = 10; // quiet at 0.8-1.2 s
const snapped = snapToSilence({
  atSeconds: 0.5,
  envelope: farSilence,
  windowSeconds: 0.02,
  searchSeconds: 1,
  clampSeconds: 1.2,
  durationSeconds: 10,
});
assert.ok(snapped.cutSeconds >= 0 && snapped.cutSeconds <= 1.7, "a cut stays within its clamp of the card change");

// A unit shorter than the floor is refused by name, not merged into its neighbour.
const shortUnit = planFilmClipCuts({
  durationSeconds: 30,
  cardChangesSeconds: [0, 4, 30],
  envelope: envelopeWithDipsAt([4, 29], 30),
  unitCardCounts: [1, 1],
  minClipSeconds: 8,
});
assert.equal(shortUnit.clips.length, 1, "the long unit still cuts");
assert.equal(shortUnit.refusals.length, 1, "the short one is refused");
assert.equal(shortUnit.refusals[0].reason, "unit_too_short");

// A unit longer than the platform ceiling is refused rather than published as something it is not.
const longUnit = planFilmClipCuts({
  durationSeconds: 240,
  cardChangesSeconds: [0, 120, 239],
  envelope: envelopeWithDipsAt([120, 239], 240),
  unitCardCounts: [1, 1],
  maxClipSeconds: 90,
});
assert.equal(longUnit.clips.length, 0, "nothing over the ceiling is emitted");
assert.equal(longUnit.refusals[0].reason, "unit_too_long");

// A plan that does not agree with the picture is refused whole, never cut on a guess.
const disagreeing = planFilmClipCuts({
  durationSeconds: 60,
  cardChangesSeconds: [0, 20],
  envelope: envelopeWithDipsAt([20], 60),
  unitCardCounts: [1, 1, 1],
});
assert.equal(disagreeing.clips.length, 0, "a page plan that disagrees with the measured cards cuts nothing");
assert.equal(disagreeing.refusals[0].reason, "cards_do_not_match_plan");

// ---------------------------------------------------------------- one unit is not a clip

const singleAyah: QuranFilmAyah[] = [{ ayahNumber: 1, text: "قُلْ يَٰٓأَيُّهَا ٱلْكَٰفِرُونَ" }];
const single = planFilmClipRequests({
  parentRequestId: "film-1",
  parentUrl: "https://www.youtube.com/watch?v=abc123",
  parentTitle: "سورة الكافرون",
  parentApprovalSnapshotHash: "hash",
  parentVideoUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/film-1.mp4",
  category: "quran",
  audience: "general",
  ayahs: singleAyah,
  durationSeconds: 10,
  cardChangesSeconds: [0, 9.6],
  envelope: envelopeWithDipsAt([9.6], 10),
  composition: { lineChars: 34, linesPerPage: 12 },
  parentCaption: "سورة الكافرون",
});
assert.equal(single.rows.length, 0, "a ten-second single-verse film produces no clip: the clip would be the film");
assert.equal(single.refusals.at(-1)?.reason, "single_unit_film");

// ---------------------------------------------------------------- the rows a multi-verse film writes

// Each verse is longer than one page at this wrap, so each gets a card of its own - the shape a film takes
// when its verses are long enough to be worth a clip each.
const twoAyahs: QuranFilmAyah[] = [
  { ayahNumber: 1, text: "قُلْ يَٰٓأَيُّهَا ٱلْكَٰفِرُونَ لَا أَعْبُدُ مَا تَعْبُدُونَ" },
  { ayahNumber: 2, text: "وَلَا أَنتُمْ عَٰبِدُونَ مَآ أَعْبُدُ وَلَآ أَنَا۠ عَابِدٌ مَّا عَبَدتُّمْ" },
];
const two = planFilmClipRequests({
  parentRequestId: "film-2",
  parentUrl: "https://zikrmediaofficial.dpdns.org/videos/zikr-abc",
  parentTitle: "سورة الكافرون",
  parentApprovalSnapshotHash: "parent-hash",
  parentVideoUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/film-2.mp4",
  category: "quran",
  audience: "general",
  ayahs: twoAyahs,
  durationSeconds: 30,
  cardChangesSeconds: [0, 14, 29.5],
  envelope: envelopeWithDipsAt([14, 29.5], 30),
  composition: { lineChars: 40, linesPerPage: 1 },
  parentCaption: "سورة الكافرون — تلاوة: عاقب عزيز",
});
assert.equal(two.rows.length, 2, "two verses, two clips");
assert.equal(two.rows[0].automationKey, "clip:film-2:1-1", "the key names the film and the window, so a second run writes nothing");
assert.ok(two.rows[0].content.clip && (two.rows[0].content.clip as Record<string, unknown>).parentApprovalSnapshotHash === "parent-hash", "each clip carries its parent's approval fingerprint");
assert.equal((two.rows[1].content.clip as Record<string, unknown>).masterUrl, "https://res.cloudinary.com/dcuveyab9/video/upload/film-2.mp4", "the clip's audio window is cut from the film's own master");
assert.ok(String((two.rows[0].content.clip as Record<string, unknown>).caption).includes("https://zikrmediaofficial.dpdns.org/videos/zikr-abc"), "each clip's description points at the film");
assert.equal(two.rows[0].durationSeconds, 14, "the clip's length is the window it was cut at");
assert.equal(two.rows[1].automationKey, "clip:film-2:2-2", "the second clip names its own window");

// ---------------------------------------------------------------- the pointer

const caption = buildClipCaption("سورة الجمعة — الآيات ١-١١\n\nتلاوة: عاقب عزيز", "https://www.youtube.com/watch?v=gyygzU-nqUI");
assert.ok(caption.includes("https://www.youtube.com/watch?v=gyygzU-nqUI"), "the clip's description points at the film");
assert.ok(caption.startsWith("سورة الجمعة"), "and keeps the film's own caption, which carries the credits");
assert.equal(buildClipCaption(caption, "https://www.youtube.com/watch?v=gyygzU-nqUI"), caption, "adding the pointer twice changes nothing");

// ---------------------------------------------------------------- three a day

assert.deepEqual(resolveClipPublishAllowance({ claimedToday: 0 }), { allowed: true, remaining: 3, dailyCap: 3 });
assert.deepEqual(resolveClipPublishAllowance({ claimedToday: 2 }), { allowed: true, remaining: 1, dailyCap: 3 });
assert.deepEqual(resolveClipPublishAllowance({ claimedToday: 3 }), { allowed: false, remaining: 0, dailyCap: 3 });
assert.deepEqual(resolveClipPublishAllowance({ claimedToday: 9 }), { allowed: false, remaining: 0, dailyCap: 3 }, "a day over the cap cannot go further over");

console.log("clip cut plan: ok");
