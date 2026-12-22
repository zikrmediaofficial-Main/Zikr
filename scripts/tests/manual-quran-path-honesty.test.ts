/**
 * The manual quran path tells the truth, and it films the verse it says it films.
 *
 * History, because the test is the record: the picker offered 86 verses, the store held 86 of them, and 82
 * could not be filmed - but every cause came back as the same message saying the verse was not in the store.
 * The verse was never the problem. Then the path was closed, because the only film it could make was the whole
 * chapter under a narrower card. It is open again on a narrower footing: fourteen chapters carry measured ayah
 * boundaries, so a verse inside one of them is cut at the measured edge, and a verse we cannot cut is refused
 * with a sentence that names the reason.
 *
 * What this holds: the offered list contains only verses with a measured window; the window the resolver
 * reports is the timing table's own numbers; the two refusals are different sentences; and the route carries
 * the window into the request so the render cuts the recording instead of playing the chapter.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  QURAN_COLLECTION_GROUPS,
  filmableQuranCollections,
  listQuranCollections,
} from "../../src/features/videos/data/curated-quran-collections";
import { bundledQuranAudioUrl } from "../../src/features/videos/services/bundled-quran-audio";
import { QURAN_AYAH_TIMINGS } from "../../src/features/videos/services/quran-ayah-windows";
import { quranSourceFailure } from "../../src/features/videos/services/video-sources";
import {
  manualQuranFilmRefusal,
  MANUAL_QURAN_PATH_UNAVAILABLE_AR,
} from "../../src/features/videos/services/quran-manual-film-policy";

// ---- 1. the offered list contains nothing that cannot resolve ----
const offered = filmableQuranCollections().flatMap((collection) =>
  collection.picks.map((pick) => ({ ...pick, collection: collection.id })),
);
assert.ok(offered.length > 0, "the picker must offer something");
for (const pick of offered) {
  const timings = QURAN_AYAH_TIMINGS.get(pick.surahId) ?? [];
  const timing = timings.find((entry) => entry.ayahNumber === pick.ayahNumber);
  assert.ok(
    timing,
    `offered verse ${pick.surahId}:${pick.ayahNumber} has no measured window, so the path cannot cut it`,
  );
  assert.ok(timing.endMs > timing.startMs, `${pick.surahId}:${pick.ayahNumber} has an empty window`);
  assert.ok(
    bundledQuranAudioUrl(pick.surahId),
    `offered verse ${pick.surahId}:${pick.ayahNumber} has a window but no recording to cut it from`,
  );
}

// Every group still exists, so a filter that empties one is visible rather than silent.
for (const group of QURAN_COLLECTION_GROUPS) {
  assert.ok(Array.isArray(listQuranCollections(group.id)), `group ${group.id} still answers`);
}

// ---- 2. the window is the measured boundary, not an estimate ----
const sources = readFileSync("src/features/videos/services/video-sources.ts", "utf8");
assert.match(
  sources,
  /const timing = timings\?\.find\(\(entry\) => entry\.ayahNumber === ayahNumber\);/,
  "the resolver looks the verse up in the measured timings",
);
assert.match(sources, /audioStartMs: timing\.startMs,/, "and reports the measured start");
assert.match(sources, /audioEndMs: timing\.endMs,/, "and the measured end");
assert.match(sources, /id: `quran:\$\{surahId\}:\$\{ayahNumber\}`,/, "and its id is the verse, not ayah 1");
// The verse resolver must not collapse every pick to ayah 1 - but a WHOLE-CHAPTER source is ayah 1
// by definition, and its id is correct. So the check is that the ayah-1 id appears exactly once and
// belongs to the chapter resolver, not that it is absent: forbidding it outright would fail the
// whole-chapter path this branch exists to allow, which is what it did.
const chapterResolverAt = sources.indexOf("export async function resolveQuranChapterSource");
assert.ok(chapterResolverAt > 0, "the chapter resolver is still there");
const ayahOneIds = [...sources.matchAll(/id: `quran:\$\{surahId\}:1`,/g)].map((match) => match.index ?? -1);
assert.equal(ayahOneIds.length, 1, "the ayah-1 id appears once, in the chapter resolver");
assert.ok(
  ayahOneIds[0] > chapterResolverAt,
  "and it is the chapter resolver's: a whole chapter is ayah 1, a verse pick is not",
);

// ---- 3. the two refusals are different sentences, and neither blames the verse ----
const noTimings = quranSourceFailure({ surahId: 1, ayahNumber: 1, hasRow: true, text: "بسم الله", hasTimings: false });
assert.equal(noTimings?.reason, "no-timings", "a stored verse in an unmeasured chapter is a timing failure");
assert.match(String(noTimings?.message), /غير مقيسة/, "and says the boundaries are unmeasured");

const noAudio = quranSourceFailure({ surahId: 2, ayahNumber: 1, hasRow: true, text: "الم", hasTimings: false });
assert.equal(noAudio?.reason, "no-audio", "a chapter with no recording is an audio failure");
assert.match(String(noAudio?.message), /بلا تلاوة محفوظة/, "and says the recording is missing");

const missing = quranSourceFailure({ surahId: 94, ayahNumber: 99, hasRow: false, text: null, hasTimings: true });
assert.equal(missing?.reason, "missing-verse", "a verse that is genuinely absent says so");
assert.notEqual(noTimings?.message, missing?.message, "the audio reason is not the missing-verse reason");
assert.notEqual(noAudio?.message, missing?.message, "and neither is the no-recording reason");

// ---- 4. the policy refuses what cannot be cut, and only that ----
for (const pick of offered) {
  assert.equal(
    manualQuranFilmRefusal({ surahId: pick.surahId, ayahNumber: pick.ayahNumber }),
    null,
    `offered verse ${pick.surahId}:${pick.ayahNumber} must not be refused: it has a measured window`,
  );
}
// Al-Fatiha used to be this example; it has measured boundaries now, so the example is the one bundled
// chapter the alignment gate still refuses - Ash-Sharh, whose fifth ayah the recording did not carry.
assert.equal(
  manualQuranFilmRefusal({ surahId: 94, ayahNumber: 1 }),
  MANUAL_QURAN_PATH_UNAVAILABLE_AR,
  "a bundled chapter with no measured boundaries is refused with the timing sentence",
);
assert.match(
  String(manualQuranFilmRefusal({ surahId: 2, ayahNumber: 1 })),
  /بلا تلاوة محفوظة/,
  "a chapter with no recording is refused with the audio sentence",
);
assert.equal(manualQuranFilmRefusal({ surahId: 94, ayahNumber: 0 }), null, "ayah 0 is the validation's business");

// ---- 5. the route carries the window, so the render cuts the recording ----
const route = readFileSync("src/app/api/admin/videos/create/route.ts", "utf8");
assert.match(route, /quranWindow: \{ fromAyah: source\.window\.fromAyah, toAyah: source\.window\.toAyah \}/, "the route writes the window");
assert.match(route, /audioStartMs: source\.audioStartMs \?\? null,/, "and the measured start the render cuts at");
assert.match(route, /audioEndMs: source\.audioEndMs \?\? null,/, "and the measured end");
assert.match(route, /import \{ manualQuranFilmRefusal \}/, "and refuses with the shared rule");

// ---- 6. every consumer of the list inherits the filter ----
const pickerSource = readFileSync("src/features/admin/video-studio/components/quran-verse-picker.tsx", "utf8");
assert.ok(!/QURAN_COLLECTIONS\b/.test(pickerSource), "the verse picker reads the unfiltered list");
assert.match(pickerSource, /filmableQuranCollections\(\)/, "the verse picker reads the filtered list");
const matcher = readFileSync("src/features/admin/video-studio/components/quran-situation-matcher.tsx", "utf8");
assert.ok(!/QURAN_COLLECTIONS\b/.test(matcher), "the matcher reads the unfiltered list");
assert.match(matcher, /filmableQuranCollections\(\)/, "the matcher reads the filtered list");

console.log(
  `manual-quran-path-honesty: ${offered.length} verses offered, every one with a measured window; ` +
    `the timing refusal and the audio refusal are different sentences; the route carries the window`,
);
