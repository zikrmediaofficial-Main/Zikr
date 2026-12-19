/**
 * THE SIX PLANTED DEFECTS ARE THE POINT OF THIS FILE, so they come first.
 *
 * A gate is only worth what it refuses. Six defects are planted one at a time, each in a different
 * week - a quotation the verse does not carry, a story resting on nothing, a segment with no markup
 * entry, a verse that is not in the mushaf, a clause that contradicts its verse, a two-word
 * quotation - and every one of them is asserted twice: that week refuses, AND the other seven still
 * pass. A gate that refuses everything fails the second assertion as surely as one that refuses
 * nothing fails the first, and without both, "it refused" proves nothing.
 *
 * The controls live at the bottom of the file only because the season's measurements are printed
 * above them; the reasoning belongs here.
 *
 * The rest of the file is the record. An episode renders when its own record is complete, and the
 * record states what was checked and what was not - per week, not one word for the season. The
 * counts are the season's honest summary: six fragments are the Quran's words checked character for
 * character, nine retellings are anchored to their verse's own words (the eight stories plus one
 * reflection that names Ayyub outright), fifteen retellings no word-level check reaches, sixteen
 * craft segments are the show's own voice.
 *
 * The gate's job, stated once so no later edit has to guess: it refuses a FALSE CLAIM, not
 * unmeasured language. A story that asserts something about a verse the verse does not carry is a
 * truth problem and refuses. A hook in Egyptian Arabic that shares no words with the Uthmani text is
 * the show's own voice leading in - refusing it would block the season forever on a technicality
 * that is not a truth problem, so it is named on the record as unmeasured instead, and the
 * contradiction screen covers what word-matching cannot.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { HADY_EPISODES } from "../../src/features/videos/data/hady-episodes";
import {
  HADY_EPISODE_SEGMENT_MARKUP,
  type HadyScriptMarkup,
} from "../../src/features/videos/data/hady-episode-segment-markup";
import {
  hadyScriptSha256,
  validateHadyEpisodeForProduction,
  type EpisodeSegment,
  type HadyEpisode,
} from "../../src/features/videos/shows/episode-contract";
import { backgroundForTheme, SHOW_TOPIC_BACKGROUNDS } from "../../src/features/videos/shows/topic-backgrounds";
import {
  approveHadyEpisodeForRender,
  measureHadySeason,
  readHadyApprovalRecord,
  verifyHadyApprovalForRender,
} from "../../src/features/videos/services/hady-episode-approval";
import { buildMushafCorpus, type MushafAyahRow } from "../../src/features/videos/services/verse-gate";

const corpus = buildMushafCorpus(
  JSON.parse(readFileSync(fileURLToPath(new URL("../../public/quran/mushaf-hafs.json", import.meta.url)), "utf8")) as MushafAyahRow[],
);
const knownBackgrounds = new Set(Object.values(SHOW_TOPIC_BACKGROUNDS).flatMap((entry) => [entry.primary, ...entry.alternates]));
const NOW = new Date("2026-12-19T11:00:00.000Z");

const episodeOf = (week: number) => {
  const episode = HADY_EPISODES.find((item) => item.week === week);
  assert.ok(episode, `week ${week} exists`);
  return episode;
};

/** The segments the worker builds: five in render order, the story carrying the source. */
const segmentsOf = (week: number): EpisodeSegment[] => {
  const episode = episodeOf(week);
  return (["hook", "advice", "story", "reflection", "closing"] as const).map((id, index) => ({
    id,
    text: episode[id],
    ...(index === 2 ? { sourceRefs: [{ kind: episode.sourceKind, reference: episode.sourceId, verified: true }] } : {}),
  }));
};

const approve = (week: number, options: { segments?: EpisodeSegment[]; markup?: HadyScriptMarkup } = {}) =>
  approveHadyEpisodeForRender({
    week,
    sourceId: episodeOf(week).sourceId,
    segments: options.segments ?? segmentsOf(week),
    markup: options.markup ?? HADY_EPISODE_SEGMENT_MARKUP[week],
    corpus,
    season: measureHadySeason(corpus),
    now: NOW,
  });

const replaceText = (segments: readonly EpisodeSegment[], id: string, text: string): EpisodeSegment[] =>
  segments.map((segment) => (segment.id === id ? { ...segment, text } : segment));

// --- every week passes on its own record, and the record says what was measured ---

const seasonTotals = { segments: 0, quotedStretches: 0, quotedWords: 0, anchored: 0, unanchored: 0, craft: 0, clauses: 0, flagged: 0 };
const records: Record<number, ReturnType<typeof approve>> = {};

for (const week of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const verdict = approve(week);
  records[week] = verdict;
  assert.equal(verdict.approved, true, `week ${week} is approved: ${verdict.approved ? "" : verdict.reason}`);
  if (!verdict.approved) continue;

  const { record } = verdict;
  assert.equal(record.week, week, "the record names the week it covers");
  assert.equal(record.approvedBy.kind, "gate", "the gate is the approving authority when no human read the week");
  assert.equal(record.shown.scriptSha256, hadyScriptSha256(segmentsOf(week)), "the record covers this text");
  assert.equal(record.shown.sourceId, episodeOf(week).sourceId, "and this source");
  assert.equal(record.measured.week, week);
  assert.equal(record.measured.counts.refused, 0, "an approved week has no refused segment");
  assert.equal(record.measured.screen.flagged.length, 0);
  assert.ok(record.measured.summary.includes(`الأسبوع ${week} (`), "the record carries its own sentence");
  assert.match(record.measured.limits, /فحص التناقض/, "and answers what happens if an unmeasured segment is wrong");
  assert.match(record.measured.limits, /بلا قراءة|لا تجتاز فحصًا/);
  assert.ok(record.measured.season, "the record carries the season it sits in");
  assert.deepEqual(
    { ...record.measured.season! },
    { segments: 40, unmeasuredSegments: 15, clausesRead: 259, flagged: 0 },
    "and the season totals are measured, not typed",
  );

  // The record is only worth having if a reader can tell what was NOT checked. Every unanchored
  // retelling is named with its verse; the tafsir comparison that was refused says so.
  for (const entry of record.measured.notMeasured) {
    assert.ok(entry.reference.startsWith("quran:"), `week ${week}: ${entry.id} is named with the verse it rests on`);
    assert.ok(entry.why.length > 20, `week ${week}: ${entry.id} says why it could not be measured`);
  }
  assert.equal(record.measured.tafsir.wired, false, "the tafsir comparison is recorded as not wired");
  assert.match(record.measured.tafsir.why, /20 من 24/);

  seasonTotals.segments += record.measured.counts.segments;
  seasonTotals.quotedStretches += record.measured.counts.quotedStretches;
  seasonTotals.quotedWords += record.measured.counts.quotedWords;
  seasonTotals.anchored += record.measured.counts.retellingAnchored;
  seasonTotals.unanchored += record.measured.counts.retellingUnanchored;
  seasonTotals.craft += record.measured.counts.craft;
  seasonTotals.clauses += record.measured.screen.clausesRead;
  seasonTotals.flagged += record.measured.screen.flagged.length;

  console.log(`week ${week}: ${record.measured.summary}`);
}

// The season's own summary, pinned: an edit that quietly turns a retelling into a quotation, or
// stops counting what the gate cannot see, fails here rather than passing unnoticed.
assert.deepEqual(
  { ...seasonTotals },
  { segments: 40, quotedStretches: 6, quotedWords: 37, anchored: 9, unanchored: 15, craft: 16, clauses: 259, flagged: 0 },
  "the season measures what the record says it measures",
);

// --- the controls: one defect in one week refuses that week, and only that week ---

const refusals: Array<{ name: string; week: number; verdict: ReturnType<typeof approve>; expect: RegExp }> = [];

/** Every other week still passes, so a rule that refuses everything cannot pass this test. */
const onlyThatWeekRefused = (week: number, verdict: ReturnType<typeof approve>) => {
  assert.equal(verdict.approved, false, "the planted defect is refused");
  for (const other of [1, 2, 3, 4, 5, 6, 7, 8].filter((candidate) => candidate !== week)) {
    const verdictOther = approve(other);
    assert.equal(verdictOther.approved, true, `week ${other} still passes while week ${week} is refused`);
  }
};

// 1. A quoted stretch that is not the verse's words.
const wrongQuoteMarkup: HadyScriptMarkup = {
  ...HADY_EPISODE_SEGMENT_MARKUP[2],
  story: { kind: "retelling", source: "quran:27:19", quoted: { reference: "quran:27:19", words: "وكان سليمان يشكر ربه في كل أمر" } },
};
const wrongQuote = approve(2, { markup: wrongQuoteMarkup });
refusals.push({ name: "a quoted stretch the verse does not carry", week: 2, verdict: wrongQuote, expect: /ليست في quran:27:19/ });

// 2. A script with one segment resting on nothing: the story, whose whole job is to report the verse,
//    replaced by a paragraph that shares none of the verse's words.
const restingOnNothing = approve(5, {
  segments: replaceText(segmentsOf(5), "story", "النهارده هنتكلم عن تنظيم الوقت والفلوس والبنوك والقروض وشرا البيت."),
});
refusals.push({
  name: "a story resting on nothing",
  week: 5,
  verdict: restingOnNothing,
  expect: /الحكاية تقوم على quran:19:47 ولا تشترك/,
});

// 3. A segment nobody decided about: the markup has no entry for it.
const unmarkedMarkup: HadyScriptMarkup = { ...HADY_EPISODE_SEGMENT_MARKUP[3] };
delete (unmarkedMarkup as Record<string, unknown>).reflection;
const unmarked = approve(3, { markup: unmarkedMarkup });
refusals.push({ name: "a segment with no markup entry", week: 3, verdict: unmarked, expect: /reflection بلا مدخل في الترميز/ });

// 4. A retelling pointed at a verse that does not exist.
const missingVerseMarkup: HadyScriptMarkup = {
  ...HADY_EPISODE_SEGMENT_MARKUP[4],
  story: { kind: "retelling", source: "quran:12:999" },
};
const missingVerse = approve(4, { markup: missingVerseMarkup });
refusals.push({ name: "a verse that is not in the mushaf", week: 4, verdict: missingVerse, expect: /وليس آية في مصحف المستودع/ });

// 5. A clause that contradicts its verse. This is the one a person used to be asked to read; with the
//    gate approving, a flag refuses instead of waiting for a reader who is not there.
const contradicting = approve(1, {
  segments: replaceText(segmentsOf(1), "reflection", "أيوب ما كانش صابر على البلاء، وده اللي خلّاه يتعب أكتر."),
});
refusals.push({ name: "a clause that contradicts the verse", week: 1, verdict: contradicting, expect: /أشار فحص التناقض/ });

// 6. A quotation too short to be one: two words match half the Quran.
const shortQuoteMarkup: HadyScriptMarkup = {
  ...HADY_EPISODE_SEGMENT_MARKUP[8],
  story: {
    kind: "retelling",
    source: "quran:7:23",
    quoted: { reference: "quran:7:23", words: "ربنا ظلمنا" },
  },
};
const shortQuote = approve(8, { markup: shortQuoteMarkup });
refusals.push({ name: "a two-word quotation", week: 8, verdict: shortQuote, expect: /قصيرة جدًا لتكون اقتباسًا/ });

for (const control of refusals) {
  assert.equal(control.verdict.approved, false, `${control.name}: the gate must refuse`);
  if (!control.verdict.approved) {
    assert.match(control.verdict.reason, control.expect, `${control.name}: the refusal names what it measured - got: ${control.verdict.reason}`);
    // A refusal is a record, and it has to survive the row and the reader - otherwise the panel
    // shows a refused Thursday exactly as it shows a Thursday on which nothing ran.
    const refused = control.verdict.record;
    assert.equal(refused.status, "refused", `${control.name}: the refusal is a record`);
    assert.equal(refused.week, control.week, `${control.name}: and it names its own week`);
    assert.deepEqual(refused.reasons, [control.verdict.reason], `${control.name}: with the reasons the gate found`);
    assert.equal(refused.refusedBy.kind, "gate", `${control.name}: and the authority that refused it`);
    assert.match(refused.shown.scriptSha256, /^[a-f0-9]{64}$/, `${control.name}: covering the text it measured`);
    assert.ok(refused.measured.counts.segments > 0, `${control.name}: carrying what it measured before it refused`);
    const readBack = readHadyApprovalRecord({ workflow: "hady-program", hadyReview: refused });
    assert.ok(readBack, `${control.name}: the refusal reads back off the row`);
    assert.equal(readBack.status, "refused", `${control.name}: as a refusal, not as an absence`);
    assert.equal(readBack.measured.summary, refused.measured.summary, `${control.name}: with the sentence it measured`);
  }
  onlyThatWeekRefused(control.week, control.verdict);
  console.log(`control refused week ${control.week} - ${control.name}`);
}

// The reader is structural about a refusal the same way it is about an approval: a refusal that
// names no reason is not a record, and neither is one whose measurements are missing.
assert.equal(
  readHadyApprovalRecord({ hadyReview: { status: "refused", refusedBy: { kind: "gate", gate: "x", version: 1 }, reasons: [], measured: { counts: {} } } }),
  null,
  "a refusal with no reasons reads as no record at all",
);
assert.equal(
  readHadyApprovalRecord({ hadyReview: { status: "refused", refusedBy: { kind: "gate", gate: "x", version: 1 }, reasons: ["سبب"] } }),
  null,
  "and a refusal with no measurements is not a record either",
);

// --- the renderer does not trust the row: it re-measures the script ---

const week3 = records[3];
assert.ok(week3?.approved);
if (week3?.approved) {
  const accepted = verifyHadyApprovalForRender({
    review: week3.record,
    week: 3,
    sourceId: episodeOf(3).sourceId,
    segments: segmentsOf(3),
    corpus,
  });
  assert.equal(accepted.ok, true, "the record the gate produced is the record the renderer accepts");

  // The seed writes the record into the row, and a person reads it there afterwards - the only
  // moment anyone can judge a film that a Thursday run approved with nobody watching.
  const rowContent = { workflow: "hady-program", hadyReview: week3.record };
  const readBack = readHadyApprovalRecord(rowContent);
  assert.ok(readBack, "the record on the row reads back");
  assert.equal(readBack.measured.summary, week3.record.measured.summary, "with the sentence that says what was checked");
  assert.equal(readBack.measured.notMeasured.length, week3.record.measured.notMeasured.length, "and the segments it could not measure");
  assert.equal(readBack.measured.tafsir.wired, false, "and the comparison it refused");
  assert.equal(readHadyApprovalRecord({ workflow: "hady-program" }), null, "a row with no record reads as none");
  assert.equal(
    readHadyApprovalRecord({ hadyReview: { status: "approved" } }),
    null,
    "an approval that carries no measurements reads as no record at all",
  );

  const edited = replaceText(segmentsOf(3), "advice", segmentsOf(3)[1].text + " وزيادة");
  const changed = verifyHadyApprovalForRender({
    review: week3.record,
    week: 3,
    sourceId: episodeOf(3).sourceId,
    segments: edited,
    corpus,
  });
  assert.equal(changed.ok, false, "a script edited after approval is refused");
  if (!changed.ok) assert.match(changed.reason, /changed since it was approved/);

  const otherSource = verifyHadyApprovalForRender({
    review: week3.record,
    week: 3,
    sourceId: "quran:2:255",
    segments: segmentsOf(3),
    corpus,
  });
  assert.equal(otherSource.ok, false, "an approval cannot release a different source");

  const bareApproval = { ...week3.record, measured: undefined };
  const bare = verifyHadyApprovalForRender({
    review: bareApproval,
    week: 3,
    sourceId: episodeOf(3).sourceId,
    segments: segmentsOf(3),
    corpus,
  });
  assert.equal(bare.ok, false, "an approval that says nothing about what was measured approves nothing");
  if (!bare.ok) assert.match(bare.reason, /does not say what was measured/);

  const editedCounts = { ...week3.record, measured: { ...week3.record.measured, counts: { ...week3.record.measured.counts, retellingUnanchored: 0 } } };
  const lying = verifyHadyApprovalForRender({
    review: editedCounts,
    week: 3,
    sourceId: episodeOf(3).sourceId,
    segments: segmentsOf(3),
    corpus,
  });
  assert.equal(lying.ok, false, "a record whose counts do not match the script is refused");
  if (!lying.ok) assert.match(lying.reason, /the record no longer describes this text/);

  const anonymousHuman = { ...week3.record, approvedBy: { kind: "human", reviewer: "   " } };
  const anonymous = verifyHadyApprovalForRender({
    review: anonymousHuman,
    week: 3,
    sourceId: episodeOf(3).sourceId,
    segments: segmentsOf(3),
    corpus,
  });
  assert.equal(anonymous.ok, false, "a record claiming a human approver must name one");

  const machineHuman = { ...week3.record, approvedBy: { kind: "human", reviewer: "system:zikr-video-factory" } };
  const machine = verifyHadyApprovalForRender({
    review: machineHuman,
    week: 3,
    sourceId: episodeOf(3).sourceId,
    segments: segmentsOf(3),
    corpus,
  });
  assert.equal(machine.ok, false, "a machine cannot be recorded as the human approver");
}

// --- an episode reaches the production contract with the gate's record ---

const seeded = (week: number): HadyEpisode => {
  const episode = episodeOf(week);
  const verdict = records[week];
  assert.ok(verdict?.approved, `week ${week} has an approval to carry`);
  return {
    week,
    titleAr: episode.titleAr,
    theme: episode.theme,
    background: backgroundForTheme(episode.theme),
    segments: segmentsOf(week),
    review: verdict.record,
  };
};

for (const week of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const production = validateHadyEpisodeForProduction(seeded(week), knownBackgrounds);
  assert.equal(production.ok, true, `week ${week} passes the production contract: ${production.errors.join(" | ")}`);
}

// And the contract still refuses a bare approval with no measurements, so the gate cannot be
// bypassed by writing "approved" on a row.
const bypass = seeded(1);
const bypassCheck = validateHadyEpisodeForProduction(
  { ...bypass, review: { status: "approved", reviewedAt: NOW.toISOString(), shown: bypass.review.shown } },
  knownBackgrounds,
);
assert.equal(bypassCheck.ok, false, "an approval with no approver and no measurements is refused");
assert.ok(bypassCheck.errors.some((message) => /must say who approved|approves nothing/.test(message)), bypassCheck.errors.join(" | "));

// --- the two paths that can release an episode call the gate ---

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(worker, /approveHadyEpisodeForRender\(/, "the worker approves through the gate");
assert.match(worker, /verifyHadyApprovalForRender\(/, "and the renderer re-measures the script");
assert.ok(!worker.includes("HADY_REVIEW"), "no season-wide approval constant is read anywhere");
const route = readFileSync("src/app/api/admin/videos/create/route.ts", "utf8");
assert.match(route, /approveHadyEpisodeForRender\(/, "the admin create route approves through the same gate");

console.log(
  `hady verification gate: ${seasonTotals.quotedStretches} quoted fragments, ${seasonTotals.anchored} anchored retellings, ` +
    `${seasonTotals.unanchored} unmeasured, ${seasonTotals.craft} craft segments, and ${refusals.length} controls that refuse.`,
);
