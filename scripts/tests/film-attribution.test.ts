/**
 * Film attribution: a published film is joined to the scenes it was made from and to its views.
 *
 * The assertions here are about what the report refuses to say as much as what it says. A film with no
 * attribution must be counted rather than dropped; a film with no measured count must not read as a zero;
 * a group of two must not be ranked. Each of those is a way a performance report flatters itself, and the
 * owner is going to steer the store by this number.
 */
import assert from "node:assert/strict";

import {
  MIN_FILMS_TO_RANK,
  buildAttributionReport,
  groupByFamily,
  groupByScene,
  groupBySceneOrigin,
  indexStore,
  readRenderBackground,
  type AttributedFilm,
  type AttributionInsightRow,
  type AttributionQueueRow,
  type AttributionRequestRow,
  type AttributionStore,
} from "../../src/features/videos/services/film-attribution";

const NOW = new Date("2026-12-20T00:00:00.000Z");

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

const STORE: AttributionStore = {
  scenes: [
    { id: "set-01-night-sea", kind: "plate", topic: "quran", family: "clay", path: "media/clay-sets/set-01.png", licence: "ours", motionScore: 1 },
    { id: "set-03-town-gate", kind: "plate", topic: "quran", family: "clay", path: "media/clay-sets/set-03.png", licence: "ours", motionScore: 1 },
    {
      id: "light-orb-01",
      kind: "clip",
      topic: "adhkar",
      family: "light",
      cloudinary: null,
      licence: "ours",
      motionScore: 0.9,
      source: { plate: "media/light/orb-01.png", move: "slow-sway" },
    },
  ],
  sequences: [
    { id: "quran-night", topic: "quran", family: "clay", sceneIds: ["set-01-night-sea", "set-03-town-gate"] },
    { id: "adhkar-light", topic: "adhkar", family: "light", sceneIds: ["light-orb-01", "light-orb-01"] },
  ],
};

function request(id: string, options: { family?: string | null; sequenceId?: string; sceneIds?: string[]; category?: string; attributed?: boolean } = {}): AttributionRequestRow {
  if (options.attributed === false) return { id, category: options.category ?? "quran", content: { textAr: "x" } };
  return {
    id,
    category: options.category ?? "quran",
    content: {
      render: {
        background: {
          sequenceId: options.sequenceId ?? "quran-night",
          family: options.family === undefined ? "clay" : options.family,
          totalSeconds: 30,
          scenes: (options.sceneIds ?? ["set-01-night-sea", "set-03-town-gate"]).map((sceneId, index) => ({
            id: sceneId,
            kind: "plate",
            seconds: 5,
            startSeconds: index * 4,
          })),
        },
      },
    },
  };
}

function queue(id: string, requestId: string, publishedAt: string): AttributionQueueRow {
  return { id, content_id: requestId, content_type: "clay_video", status: "published", published_at: publishedAt };
}

function insight(queueId: string, views: number | null, platform = "youtube", status: string | null = null): AttributionInsightRow {
  return {
    queue_id: queueId,
    platform,
    metrics: views === null ? {} : { views },
    captured_at: daysAgo(1),
    status,
  };
}

function report(input: {
  requests: AttributionRequestRow[];
  queue: AttributionQueueRow[];
  insights: AttributionInsightRow[];
  store?: AttributionStore;
}) {
  return buildAttributionReport({ ...input, store: input.store ?? STORE, now: NOW });
}

function main() {
  // The attribution as the render writes it, read without trusting the shape.
  assert.equal(readRenderBackground({ textAr: "x" }), null, "a film rendered before the record existed has no attribution");
  assert.equal(readRenderBackground({ render: { background: { scenes: "not an array" } } })?.scenes.length, 0, "a malformed scene list is empty, not fatal");
  const parsed = readRenderBackground(request("r1").content);
  assert.equal(parsed?.sequenceId, "quran-night");
  assert.equal(parsed?.family, "clay");
  assert.deepEqual(parsed?.scenes.map((scene) => scene.id), ["set-01-night-sea", "set-03-town-gate"]);
  assert.equal(parsed?.scenes[0].seconds, 5);

  // One published film with five views: the join works at all.
  const single = report({
    requests: [request("r1")],
    queue: [queue("q1", "r1", daysAgo(10))],
    insights: [insight("q1", 5)],
  });
  assert.equal(single.coverage.publishedFilms, 1);
  assert.equal(single.coverage.attributedFilms, 1);
  assert.equal(single.coverage.measuredFilms, 1);
  assert.equal(single.families.find((family) => family.key === "clay")?.totalViews, 5);
  assert.equal(single.families.find((family) => family.key === "clay")?.rankable, false, "one film is never rankable");

  // An unattributed film is counted and printed, never dropped. This is the majority case today.
  const unattributed = report({
    requests: [request("r1", { attributed: false })],
    queue: [queue("q1", "r1", daysAgo(10))],
    insights: [insight("q1", 40)],
  });
  assert.equal(unattributed.coverage.publishedFilms, 1, "the film is still a published film");
  assert.equal(unattributed.coverage.attributedFilms, 0);
  assert.equal(unattributed.coverage.unattributedFilms, 1);
  assert.equal(unattributed.families[0].key, "(no family recorded)", "unattributed films are their own line, not clay by default");
  assert.match(unattributed.verdict, /nothing to rank/, "a report with no attributed film says so instead of ranking");

  // A published article is not a published film, even though the queue row carries a content id.
  const article = report({
    requests: [request("r1")],
    queue: [{ id: "qa", content_id: "r1", content_type: "article", status: "published", published_at: daysAgo(10) }, queue("q1", "r1", daysAgo(10))],
    insights: [insight("q1", 12)],
  });
  assert.equal(article.coverage.publishedFilms, 1, "an article in the queue is not a film");
  assert.equal(article.families.find((family) => family.key === "clay")?.totalViews, 12);

  // A film with no insight row is unmeasured, not zero.
  const unmeasured = report({
    requests: [request("r1")],
    queue: [queue("q1", "r1", daysAgo(10))],
    insights: [],
  });
  assert.equal(unmeasured.coverage.measuredFilms, 0);
  assert.equal(unmeasured.coverage.unmeasuredFilms, 1);
  assert.equal(unmeasured.families.find((family) => family.key === "clay")?.totalViews, 0);
  assert.equal(unmeasured.families.find((family) => family.key === "clay")?.medianViews, 0, "no measured film contributes no number");

  // An insight that records "not publicly playable" is a capture with no number, not a zero view count.
  const unavailable = report({
    requests: [request("r1")],
    queue: [queue("q1", "r1", daysAgo(10))],
    insights: [insight("q1", null, "youtube", "unavailable")],
  });
  assert.equal(unavailable.coverage.measuredFilms, 0);
  assert.equal(unavailable.coverage.unavailableFilms, 1);

  // A film published twice has two queue rows and one view count per platform: one film, views summed.
  const twice = report({
    requests: [request("r1")],
    queue: [queue("q1", "r1", daysAgo(10)), queue("q2", "r1", daysAgo(9))],
    insights: [insight("q1", 30), insight("q2", 12)],
  });
  assert.equal(twice.coverage.publishedFilms, 1, "a film published twice is one film");
  assert.equal(twice.families.find((family) => family.key === "clay")?.totalViews, 42);

  // Views are never summed across platforms: a Facebook reel's count is a different denominator.
  const platforms = report({
    requests: [request("r1")],
    queue: [queue("q1", "r1", daysAgo(10))],
    insights: [insight("q1", 30), insight("q1", 900, "facebook_reels")],
  });
  assert.equal(platforms.families.find((family) => family.key === "clay")?.totalViews, 30, "only the chosen platform is read");

  // The window: a film published before it is not in the report at all.
  const windowed = report({
    requests: [request("r1")],
    queue: [queue("q1", "r1", daysAgo(40))],
    insights: [insight("q1", 30)],
  });
  assert.equal(windowed.coverage.publishedFilms, 0, "40 days is outside a 28-day window");
  assert.match(windowed.verdict, /no published film in the window/);

  // A film younger than the minimum age has not finished being watched, so it is not compared yet.
  const young = report({
    requests: [request("r1")],
    queue: [queue("q1", "r1", daysAgo(1))],
    insights: [insight("q1", 7)],
  });
  assert.equal(young.coverage.tooYoungFilms, 1);
  assert.equal(young.coverage.measuredFilms, 0);
  assert.equal(young.families.find((family) => family.key === "clay")?.rankable, false);

  // Family resolution: recorded first, then the sequence in the store, then the scenes if they agree.
  const fromSequence = report({
    requests: [request("r1", { family: null })],
    queue: [queue("q1", "r1", daysAgo(10))],
    insights: [insight("q1", 5)],
  });
  assert.equal(fromSequence.families.find((family) => family.key === "clay")?.films, 1, "the sequence's family answers when the row is silent");
  const mixedScenes = report({
    requests: [request("r1", { family: null, sequenceId: "gone", sceneIds: ["set-01-night-sea", "light-orb-01"] })],
    queue: [queue("q1", "r1", daysAgo(10))],
    insights: [insight("q1", 5)],
  });
  assert.equal(
    mixedScenes.families.find((family) => family.key === "(no family recorded)")?.films,
    1,
    "two families in one film is unrecorded, not whichever came first",
  );

  // The old store shape still answers: plates and plateIds, no family field anywhere.
  const legacyStore: AttributionStore = {
    plates: [{ id: "set-01-night-sea", topic: "quran", path: "media/clay-sets/set-01.png", licence: "ours", motionScore: 1 }],
    sequences: [{ id: "quran-night", topic: "quran", plateIds: ["set-01-night-sea", "set-01-night-sea"] }],
  };
  const legacy = report({
    requests: [request("r1", { family: null, sceneIds: ["set-01-night-sea"] })],
    queue: [queue("q1", "r1", daysAgo(10))],
    insights: [insight("q1", 5)],
    store: legacyStore,
  });
  assert.equal(legacy.topics.find((topic) => topic.key === "quran")?.films, 1, "a store written before the rename still gives the topic");

  // Scene grouping: a film's whole count goes to each scene it used, and a film is one film per scene.
  const twoFilms = [
    { ...filmFixture({ id: "a", views: 100, scenes: ["set-01-night-sea", "set-03-town-gate"] }) },
    { ...filmFixture({ id: "b", views: 20, scenes: ["set-01-night-sea"] }) },
  ];
  const scenes = groupByScene(twoFilms, indexStore(STORE));
  const nightSea = scenes.find((scene) => scene.key === "set-01-night-sea");
  assert.equal(nightSea?.films, 2);
  assert.equal(nightSea?.totalViews, 120);
  assert.equal(nightSea?.medianViews, 60);
  assert.equal(scenes.find((scene) => scene.key === "set-03-town-gate")?.films, 1);
  assert.equal(nightSea?.origin, "file", "a scene with a committed path is opened as a file");
  assert.equal(scenes.find((scene) => scene.key === "light-orb-01"), undefined, "a scene no film used is not in the ranking");

  // Origin: recipe-built against committed files, from the store rather than from the render row.
  const originFilms = [
    filmFixture({ id: "a", views: 100, scenes: ["set-01-night-sea"] }),
    filmFixture({ id: "b", views: 30, scenes: ["light-orb-01"] }),
  ];
  const origins = groupBySceneOrigin(originFilms, indexStore(STORE));
  assert.equal(origins.find((origin) => origin.key === "file")?.totalViews, 100);
  assert.equal(origins.find((origin) => origin.key === "recipe")?.totalViews, 30);

  // The ranking guard itself: four measured films are printed, five are ranked.
  const four = Array.from({ length: 4 }, (_, index) =>
    filmFixture({ id: "f" + index, views: 10 + index, scenes: ["set-01-night-sea"] }),
  );
  assert.equal(groupByFamily(four)[0].rankable, false);
  assert.equal(groupByFamily([...four, filmFixture({ id: "f5", views: 14, scenes: ["set-01-night-sea"] })])[0].rankable, true);
  assert.equal(MIN_FILMS_TO_RANK, 5, "the floor is five films, and it is printed in the report");

  // The comparison that answers the owner's question, once the sample allows it.
  const clayFilms = Array.from({ length: 6 }, (_, index) => filmFixture({ id: "c" + index, views: 200, family: "clay" }));
  const lightFilms = Array.from({ length: 6 }, (_, index) => filmFixture({ id: "l" + index, views: 900, family: "light" }));
  const compared = groupByFamily([...clayFilms, ...lightFilms]);
  assert.equal(compared[0].key, "light", "the family watched more per film ranks first");

  const verdictRequests: AttributionRequestRow[] = [];
  const verdictQueue: AttributionQueueRow[] = [];
  const verdictInsights: AttributionInsightRow[] = [];
  for (let index = 0; index < 6; index += 1) {
    verdictRequests.push(request("clay-" + index, { family: "clay" }));
    verdictQueue.push(queue("qc" + index, "clay-" + index, daysAgo(12)));
    verdictInsights.push(insight("qc" + index, 200));
    verdictRequests.push(request("light-" + index, { family: "light", sequenceId: "adhkar-light", sceneIds: ["light-orb-01"], category: "adhkar" }));
    verdictQueue.push(queue("ql" + index, "light-" + index, daysAgo(12)));
    verdictInsights.push(insight("ql" + index, 900));
  }
  const comparedReport = report({ requests: verdictRequests, queue: verdictQueue, insights: verdictInsights });
  assert.match(comparedReport.verdict, /^light earns more per film/, "the verdict names the winning family and the platform");
  assert.match(comparedReport.verdict, /6 films/, "the verdict carries the sample it was read off");

  console.log("film-attribution: ok");
}

function filmFixture(options: { id: string; views: number; scenes?: string[]; family?: string }): AttributedFilm {
  return {
    requestId: options.id,
    category: "quran",
    topic: "quran",
    family: options.family ?? "clay",
    sequenceId: "quran-night",
    scenes: (options.scenes ?? []).map((id, index) => ({ id, kind: "plate", seconds: 5, startSeconds: index * 4 })),
    publishedAt: daysAgo(10),
    queueIds: ["q-" + options.id],
    views: options.views,
    viewsCapturedAt: daysAgo(1),
    ageDays: 10,
  };
}

main();
