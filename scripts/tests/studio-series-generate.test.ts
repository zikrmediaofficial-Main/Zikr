/**
 * The generate button refuses in words, and the words are computed once.
 *
 * The defect this guards: a control that fails after the click. The panel prints the refusal and the
 * action re-plans from a fresh read, so both read the same function - and these assertions pin the
 * four refusals and the order of "next" that make the sentence true.
 */
import assert from "node:assert/strict";

import {
  episodeLabel,
  episodeWriteFor,
  planNextEpisode,
  type CharacterReadinessRow,
  type StudioEpisodeRow,
  type StudioScenarioRow,
  type StudioSeriesRow,
} from "../../src/features/studio/services/series-library";

const series: StudioSeriesRow = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "nour-wa-filfil",
  name_ar: "نور وقطتها فلفل",
  name_en: "Nour and her cat Filfil",
  type_slug: "story",
  format: "story",
  status: "active",
  episodes_planned: 12,
  cadence: "weekly",
  character_ids: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
  description: null,
};

const completeCast: CharacterReadinessRow[] = [
  { character_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name_ar: "نور", complete: true, present_count: 6, required_count: 6 },
  { character_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name_ar: "فلفل", complete: true, present_count: 6, required_count: 6 },
];

function scenario(overrides: Partial<StudioScenarioRow>): StudioScenarioRow {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    series_id: series.id,
    part_number: 1,
    episode_number: 1,
    title: "مفتاح ستي",
    status: "approved",
    version: 1,
    scenario_body: "نور وقطتها فلفل\nالحلقة ١: مفتاح ستي",
    ...overrides,
  };
}

function episode(overrides: Partial<StudioEpisodeRow>): StudioEpisodeRow {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    series_id: series.id,
    part_number: 1,
    episode_number: 1,
    status: "scenario_ready",
    scenario_id: null,
    ...overrides,
  };
}

// The happy path: an approved script and a complete cast is one press away from an episode.
const ready = planNextEpisode({ series, scenarios: [scenario({})], episodes: [], readiness: completeCast });
assert.equal(ready.ok, true, "an approved scenario with a complete cast is plannable");
if (ready.ok) {
  assert.equal(ready.episodeNumber, 1);
  assert.ok(ready.preview.includes("مفتاح ستي"), "the panel shows the opening of the script it will film");
}

// A draft is not a script, and the refusal says so rather than "no scenario".
const draft = planNextEpisode({ series, scenarios: [scenario({ status: "draft" })], episodes: [], readiness: completeCast });
assert.equal(draft.ok, false);
if (!draft.ok) {
  assert.ok(draft.reason.includes("مسودة"), "a draft is refused as a draft");
  assert.ok(draft.reason.includes(series.name_ar), "and the refusal names the series");
}

// An incomplete cast is refused by name: «نور، فلفل» is actionable, "incomplete cast" is not.
const incomplete = planNextEpisode({
  series,
  scenarios: [scenario({})],
  episodes: [],
  readiness: [
    completeCast[0],
    { ...completeCast[1], complete: false, present_count: 3, required_count: 6 },
  ],
});
assert.equal(incomplete.ok, false);
if (!incomplete.ok) {
  assert.ok(incomplete.reason.includes("فلفل"), "the incomplete character is named");
  assert.ok(!incomplete.reason.includes("— نور"), "and the complete one is not in the list of the incomplete");
}

// A paused series generates nothing, whatever scripts it holds.
const paused = planNextEpisode({
  series: { ...series, status: "paused" },
  scenarios: [scenario({})],
  episodes: [],
  readiness: completeCast,
});
assert.equal(paused.ok, false);

// Next is the lowest part and episode, not the newest: a hole in the order is not skipped over.
const order = planNextEpisode({
  series,
  scenarios: [scenario({ id: "s5", episode_number: 5 }), scenario({ id: "s2", episode_number: 2 })],
  episodes: [],
  readiness: completeCast,
});
assert.equal(order.ok, true);
if (order.ok) assert.equal(order.episodeNumber, 2, "episode two is next even though five is approved too");

// An episode row at scenario_ready is not a filmed episode. The seeder places one as soon as the
// script exists, and counting it as filmed refused every series with «معندهاش أي سيناريو مكتوب»
// while nineteen episodes sat at scenario_ready that had never been generated at all. So the plan
// names that row instead of inserting a second one - which is what stops a stale press spending a
// second render.
const registered = planNextEpisode({
  series,
  scenarios: [scenario({})],
  episodes: [episode({})],
  readiness: completeCast,
});
assert.equal(registered.ok, true, "an episode row at scenario_ready is planned, not counted as filmed");
if (registered.ok) {
  assert.equal(
    registered.existingEpisodeId,
    "33333333-3333-4333-8333-333333333333",
    "the plan names the row that already exists, so the action moves it rather than inserting a duplicate",
  );
}

// An episode past scenario_ready has been generated, so it is not planned again.
const filmed = planNextEpisode({
  series,
  scenarios: [scenario({})],
  episodes: [episode({ status: "queued" })],
  readiness: completeCast,
});
assert.equal(filmed.ok, false, "an episode that is already being generated is not the next one");

// One press is one write, and a row that already exists is the row that moves. The table's unique
// index on (series_id, part_number, episode_number) is what makes a duplicate insert impossible, so
// what is left to assert is that the action does not ask for one: the plan names the row, the write
// is a patch of that same id, and there is no second write to count.
const writesForRegistered = registered.ok ? [episodeWriteFor(registered, series)] : [];
assert.equal(writesForRegistered.length, 1, "a press decides exactly one write");
assert.equal(writesForRegistered[0].kind, "patch", "a plan that names an existing row patches it rather than inserting");
if (writesForRegistered[0].kind === "patch") {
  assert.equal(
    writesForRegistered[0].episodeId,
    "33333333-3333-4333-8333-333333333333",
    "and the row it patches is the row the plan named",
  );
}

const fresh = planNextEpisode({ series, scenarios: [scenario({})], episodes: [], readiness: completeCast });
assert.equal(fresh.ok, true, "a series with no row for this episode plans one");
if (fresh.ok) {
  const write = episodeWriteFor(fresh, series);
  assert.equal(write.kind, "insert", "a series with no row yet inserts exactly one");
  assert.equal(write.partNumber, 1);
  assert.equal(write.episodeNumber, 1);
}

// The label reads as digits in Arabic, part and episode both.
assert.equal(episodeLabel(1, 1), "الجزء ١، الحلقة ١");
assert.equal(episodeLabel(2, 12), "الجزء ٢، الحلقة ١٢");
