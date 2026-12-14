import assert from "node:assert/strict";

import {
  buildBehaviorRow,
  describeRoute,
  isExcludedPath,
  stripLocale,
} from "../../src/lib/analytics/route-content";

/**
 * The first-party analytics layer records one row per behaviour event. These tests pin the
 * two things that decide what reaches the database: which paths are excluded, and how a route
 * becomes a content reference.
 */

assert.equal(isExcludedPath("/admin/analytics"), true);
assert.equal(isExcludedPath("/kids/games"), true);
assert.equal(isExcludedPath("/auth/login"), true);
assert.equal(isExcludedPath("/profile"), true);
assert.equal(isExcludedPath("/administration"), false);
assert.equal(isExcludedPath("/kids-corner"), false);
assert.equal(isExcludedPath("/quran/2"), false);

assert.equal(stripLocale("/en/quran/2"), "/quran/2");
assert.equal(stripLocale("/ar"), "/");
assert.equal(stripLocale("/en"), "/");
assert.equal(stripLocale("/hadith/bukhari/1/"), "/hadith/bukhari/1");
assert.equal(stripLocale("/"), "/");

assert.deepEqual(describeRoute("/quran/2/255"), { contentType: "quran_ayah", ref: "2/255" });
assert.deepEqual(describeRoute("/quran/18"), { contentType: "quran_surah", ref: "18" });
assert.deepEqual(describeRoute("/hadith/bukhari/1"), { contentType: "hadith", ref: "bukhari/1" });
assert.deepEqual(describeRoute("/hadith/muslim"), { contentType: "hadith_book", ref: "muslim" });
assert.deepEqual(describeRoute("/articles/prayer-guide"), { contentType: "article", ref: "prayer-guide" });
assert.deepEqual(describeRoute("/library/prayer-guide"), { contentType: "article", ref: "prayer-guide" });
assert.deepEqual(describeRoute("/en/library/prayer-guide"), { contentType: "article", ref: "prayer-guide" });
assert.deepEqual(describeRoute("/library/knowledge"), { contentType: "library", ref: "library/knowledge" });
assert.deepEqual(describeRoute("/library/knowledge/source-guide"), describeRoute("/content/source-guide"));
assert.deepEqual(describeRoute("/dua/morning"), { contentType: "dua", ref: "morning" });
assert.deepEqual(describeRoute("/videos/abc123"), { contentType: "video", ref: "abc123" });
assert.deepEqual(describeRoute("/"), { contentType: "home", ref: null });
assert.deepEqual(describeRoute("/radio"), { contentType: "radio", ref: "radio" });
assert.deepEqual(describeRoute("/en/quran/2"), { contentType: "quran_surah", ref: "2" });
assert.equal(describeRoute("/admin"), null);
assert.equal(describeRoute("/kids/games/quiz"), null);
assert.deepEqual(describeRoute("/quran/2?ref=share"), { contentType: "quran_surah", ref: "2" });

const uuidRow = buildBehaviorRow("watch", { contentType: "video", ref: "3f2504e0-4f89-11d3-9a0c-0305e82c3301" }, {
  durationSeconds: 42.7,
  metadata: { source: "home" },
});
assert.equal(uuidRow.content_id, "3f2504e0-4f89-11d3-9a0c-0305e82c3301");
assert.equal(uuidRow.action_type, "watch");
assert.equal(uuidRow.duration_seconds, 42);
assert.equal(uuidRow.metadata.source, "home");

const slugRow = buildBehaviorRow("view", { contentType: "article", ref: "prayer-guide" }, {
  durationSeconds: Number.NaN,
  path: "/articles/prayer-guide",
});
assert.equal(slugRow.content_id, null);
assert.equal(slugRow.duration_seconds, null);
assert.equal(slugRow.metadata.ref, "prayer-guide");
assert.equal(slugRow.metadata.path, "/articles/prayer-guide");

const clamped = buildBehaviorRow("read", { contentType: "quran_ayah", ref: "2/255" }, {
  durationSeconds: 999_999,
});
assert.equal(clamped.duration_seconds, 86_400);

console.log("behavior analytics mapping ok");
