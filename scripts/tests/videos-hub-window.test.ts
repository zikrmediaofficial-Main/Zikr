import assert from "node:assert/strict";
import test from "node:test";
import {
  internalGeneratedWindow,
  isInternalGeneratedVideo,
} from "../../src/features/videos/services/video-listing-availability";

const factoryFilm = (id, extra = {}) => ({
  id,
  youtubeId: `yt-${id}`,
  metadata: { generator: "zikr_internal_video_factory", generatedVideoUrl: `https://example.test/${id}.mp4` },
  ...extra,
});

const clayRow = (id) => ({
  id,
  metadata: { generator: "zikr_clay_lane" },
});

test("a row the hub will never show cannot take a slot from a film", () => {
  // The 23 December shape: one clay-lane row inside a 3-row window, and two films behind it.
  const rows = [factoryFilm("a"), clayRow("clay"), factoryFilm("b"), factoryFilm("c")];
  const window = internalGeneratedWindow(rows, 3);
  assert.deepEqual(window.map((video) => video.id), ["a", "b", "c"], "the window fills with films, not with a hole");
});

test("the window keeps the read's order", () => {
  const rows = [factoryFilm("z"), factoryFilm("y"), factoryFilm("x")];
  assert.deepEqual(internalGeneratedWindow(rows, 2).map((video) => video.id), ["z", "y"]);
});

test("a short catalogue returns what exists rather than padding", () => {
  const rows = [factoryFilm("a"), clayRow("clay")];
  assert.equal(internalGeneratedWindow(rows, 60).length, 1);
});

test("the predicate is the factory's own, not the row's presence", () => {
  assert.equal(isInternalGeneratedVideo(factoryFilm("a")), true);
  assert.equal(isInternalGeneratedVideo(clayRow("clay")), false);
  assert.equal(
    isInternalGeneratedVideo({ id: "b", metadata: { generator: "zikr_internal_video_factory" } }),
    false,
    "a factory row with no media and no youtube id is not a film the hub can show",
  );
  assert.equal(
    isInternalGeneratedVideo({ id: "c", youtubeId: "yt", metadata: { generator: "zikr_internal_video_factory" } }),
    true,
    "a factory row published only to YouTube is a film",
  );
});
