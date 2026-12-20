import assert from "node:assert/strict";
import { assertQueueMediaUrl, resolveSocialVideoMediaUrl } from "../../src/features/social/services/video-catalog-publication-policy";

// The reader drops anything that is not an absolute https URL and renders a bare card. The writer
// must refuse it instead of writing a row that looks fine and renders nothing.
assert.throws(
  () => assertQueueMediaUrl("/videos/film.mp4"),
  /absolute https URL/,
  "a site-relative path must be refused at the write",
);
assert.throws(() => assertQueueMediaUrl("http://example.test/film.mp4"), /absolute https URL/);
assert.throws(() => assertQueueMediaUrl("film.mp4"), /absolute https URL/);

assert.equal(assertQueueMediaUrl(" https://zikrmediaofficial.dpdns.org/videos/film.mp4 "), "https://zikrmediaofficial.dpdns.org/videos/film.mp4");
assert.equal(assertQueueMediaUrl(""), "", "an absent value is not an invalid one");

assert.throws(
  () => resolveSocialVideoMediaUrl({ queuedVideoUrl: "/videos/film.mp4", catalogVideoUrl: null }),
  /absolute https URL/,
  "the resolver used by every queue write must refuse a relative path",
);

console.log("Queue media guard passed: what the reader cannot render never reaches the table.");
