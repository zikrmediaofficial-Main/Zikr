import assert from "node:assert/strict";
import { assertQueueCaption, assertQueueMediaUrl, resolveSocialVideoMediaUrl } from "../../src/features/social/services/video-catalog-publication-policy";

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

// The caption is what the channel will say: an affiliate block must never reach a queue row.
assert.throws(
  () => assertQueueCaption("دعاء اليوم\n\nرابط إعلاني خارجي — قد يفتح عروضًا أو صفحات لدى جهات أخرى:\n#رابط_إعلاني #عروض_خارجية\nhttps://uplcm.com/4/12171895"),
  /affiliate (host|hashtag)/,
  "a caption carrying the affiliate block must be refused",
);
assert.throws(() => assertQueueCaption("see https://uplcm.com/4/1 for offers"), /affiliate host/);
assert.equal(assertQueueCaption("دعاء اليوم\n\nالمصدر: https://sunnah.com\nhttps://zikrmediaofficial.dpdns.org/dua"), "دعاء اليوم\n\nالمصدر: https://sunnah.com\nhttps://zikrmediaofficial.dpdns.org/dua");

// A raw media URL in prose bills metered delivery for a file the page already plays.
assert.throws(
  () => assertQueueCaption("آية اليوم\n\nشاهد: https://res.cloudinary.com/dcuveyab9/video/upload/v1797602316/auto-friday-quran.mp4"),
  /metered media URL/,
  "a caption carrying a raw Cloudinary URL must be refused",
);
