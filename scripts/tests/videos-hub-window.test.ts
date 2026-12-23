import assert from "node:assert/strict";
import test from "node:test";
import {
  isSiteProducedFilm,
  siteProducedWindow,
} from "../../src/features/videos/services/video-listing-availability";

type TestFilm = {
  id: string;
  youtubeId?: string;
  metadata: Record<string, unknown>;
};

const factoryFilm = (id: string, extra: Partial<TestFilm> = {}): TestFilm => ({
  id,
  youtubeId: `yt-${id}`,
  metadata: { generator: "zikr_internal_video_factory", generatedVideoUrl: `https://example.test/${id}.mp4` },
  ...extra,
});

// The clay series: our own production, marked as ours, carrying its own media.
const clayRow = (id: string): TestFilm => ({
  id,
  youtubeId: `yt-${id}`,
  metadata: { generator: "zikr_clay_lane", zikrOwnedMedia: true, generatedVideoUrl: `https://example.test/${id}.mp4` },
});

// A republished embed: no generator, no marker, only somebody else's youtube id.
const republishedRow = (id: string): TestFilm => ({
  id,
  youtubeId: `yt-${id}`,
  metadata: {},
});

test("a row the hub will never show cannot take a slot from a film", () => {
  // The 23 December shape: one row the hub does not show inside a 3-row window, and a film behind it.
  const rows = [factoryFilm("a"), republishedRow("embed"), factoryFilm("b"), factoryFilm("c")];
  const window = siteProducedWindow(rows, 3);
  assert.deepEqual(window.map((video) => video.id), ["a", "b", "c"], "the window fills with films, not with a hole");
});

test("a clay episode is in the window, because it is our own production", () => {
  const rows = [factoryFilm("a"), clayRow("clay"), factoryFilm("b")];
  const window = siteProducedWindow(rows, 3);
  assert.deepEqual(window.map((video) => video.id), ["a", "clay", "b"]);
});

test("the window keeps the read's order", () => {
  const rows = [factoryFilm("z"), factoryFilm("y"), factoryFilm("x")];
  assert.deepEqual(siteProducedWindow(rows, 2).map((video) => video.id), ["z", "y"]);
});

test("a short catalogue returns what exists rather than padding", () => {
  const rows = [factoryFilm("a"), republishedRow("embed")];
  assert.equal(siteProducedWindow(rows, 60).length, 1);
});

test("our own productions are films, a republished embed is not", () => {
  assert.equal(isSiteProducedFilm(factoryFilm("a")), true);
  assert.equal(isSiteProducedFilm(clayRow("clay")), true, "the clay series is produced by our own lane");
  assert.equal(isSiteProducedFilm(republishedRow("embed")), false, "a republished embed is not a ZIKR film");
  assert.equal(
    isSiteProducedFilm({ id: "b", metadata: { generator: "zikr_internal_video_factory" } }),
    false,
    "a factory row with no media and no youtube id is not a film the hub can show",
  );
  assert.equal(
    isSiteProducedFilm({ id: "c", youtubeId: "yt", metadata: { generator: "zikr_internal_video_factory" } }),
    true,
    "a factory row published only to YouTube is a film",
  );
});
