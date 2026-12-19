/**
 * A content refusal is terminal. Retrying it produces the same answer, and parking it in retry_wait
 * reports work in progress while a content gap sits there - which is how a refused quran span spent
 * the morning looking like a film that was still being made.
 */
import assert from "node:assert/strict";
import { classifyRequestRejection } from "../../src/features/videos/services/video-request-rejection";

const quranSpan = classifyRequestRejection(
  "quran video rejected: the chapter resolves but the source id quran:110:1-3 did not resolve to a filmable verse or span",
  { title: "سورة النصر" },
);
assert.equal(quranSpan.terminal, true, "an id that cannot resolve will not resolve on the second attempt");
assert.equal(quranSpan.status, "needs_source");
assert.ok(quranSpan.summary && quranSpan.summary.includes("سورة النصر"), String(quranSpan.summary));

// The message the worker used to print, still terminal: it was the same refusal wearing a wrong cause.
assert.equal(
  classifyRequestRejection("quran video rejected: the chapter resolves but the film's own text does not match it").terminal,
  true,
);
// Every category's content verdict is terminal.
for (const category of ["hadith", "adhkar", "dua", "story"]) {
  assert.equal(classifyRequestRejection(`${category} video rejected: something about the row`).terminal, true, category);
}
assert.equal(
  classifyRequestRejection("quran video rejected: narration does not exactly match the current published source text.").terminal,
  true,
);
// The older source-gap sentences stay terminal.
assert.equal(classifyRequestRejection("quran video rejected: a selected, published source is required.").terminal, true);

// A fault is not a verdict: these must still be retried.
for (const transient of [
  "fetch failed",
  "Cloudinary MP4 upload failed (HTTP 502).",
  "canceling statement due to statement timeout",
  "The operation was aborted due to timeout",
]) {
  assert.equal(classifyRequestRejection(transient).terminal, false, transient);
  assert.equal(classifyRequestRejection(transient).status, null, transient);
}

console.log("rejection-is-terminal: all checks passed");
