import assert from "node:assert/strict";
import {
  CURATED_ADHKAR_SOURCES,
  CURATED_BRIEF_MARKERS,
  assertViewerFacingText,
  listCuratedVideoSources,
  resolveCuratedVideoSource,
} from "../../src/features/videos/data/curated-content";

// No curated adhkar entry may carry builder-facing text in its text field. Two published videos
// shipped with a production brief rendered as the dhikr on 2026-12-14 (odQWX6rnuag, J6NJbY5Svzg),
// so this is the check that would have stopped them at the pool rather than on the channel.
for (const source of CURATED_ADHKAR_SOURCES) {
  assertViewerFacingText(source);
}

// The pool still has entries, and every one of them has words to say.
assert.ok(CURATED_ADHKAR_SOURCES.length >= 9, "the adhkar pool lost entries");
for (const source of CURATED_ADHKAR_SOURCES) {
  assert.ok(source.text.trim().length > 0, source.id);
  assert.ok((source.editorialNote ?? "").length > 0, source.id + " kept no brief");
}

// The three entries that were never dhikr are gone, and a direct id lookup cannot resurrect one.
for (const id of [
  "curated-adhkar-dhikr-after-salah",
  "curated-adhkar-dhikr-without-exaggeration",
  "curated-adhkar-counts",
  "curated-adhkar-morning-evening",
]) {
  assert.equal(resolveCuratedVideoSource(id), null, id);
}

// The wird split left two entries with real adhkar in them.
assert.ok(resolveCuratedVideoSource("curated-adhkar-morning-wird"));
assert.ok(resolveCuratedVideoSource("curated-adhkar-asbahna-bika"));

// The guard refuses a brief and names the entry it refused.
assert.throws(
  () => assertViewerFacingText({ id: "curated-adhkar-morning-evening", text: "كل ذكر يجب أن يحتفظ بمرجعه وعدده الخاص به" }),
  /builder-facing text/,
);

// Every marker is refused, so a future brief cannot slip in behind a different verb.
for (const marker of CURATED_BRIEF_MARKERS) {
  assert.throws(() => assertViewerFacingText({ id: "x", text: "ذكر " + marker + " كذا" }), /builder-facing text/);
}

// A category read goes through the same guard as a direct id lookup.
assert.equal(listCuratedVideoSources("adhkar").length, CURATED_ADHKAR_SOURCES.length);
