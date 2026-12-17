import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUNDLED_QURAN_SURAH_IDS } from "../../src/features/videos/services/bundled-quran-audio";
import {
  manualQuranFilmNotice,
  manualQuranFilmRefusal,
  quranDraftStepState,
  MANUAL_QURAN_PATH_UNAVAILABLE_AR,
} from "../../src/features/videos/services/quran-manual-film-policy";

// The manual quran path films a whole surah, not an ayah: the only licensed recitation is a set of chapter
// recordings with no ayah timings, so quranSource() answers every pick with quran:X:1 and the full recording.
// The duplicate the guard prevents is therefore the surah, not a verse cut out of it.
//
// Measured on 2026-12-17: thirty-six completed quran films, thirty of them on ayah 1, and the only ayah with
// two films was al-Fatiha 1:1. Every one passed every gate, because each was valid on its own.

assert.deepEqual(
  [...BUNDLED_QURAN_SURAH_IDS].sort((left, right) => left - right),
  [1, 103, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114],
  "the worker's catalogue is the twelve surahs the guard has to cover",
);

for (const surahId of BUNDLED_QURAN_SURAH_IDS) {
  assert.ok(
    manualQuranFilmRefusal({ surahId, ayahNumber: 1 }),
    `ayah 1 of bundled surah ${surahId} must be refused: it is the film the worker makes`,
  );
  // The rule itself is ayah 1, because that is the id the resolver reports for a bundled surah. The route
  // refuses on that reported id, so in practice every ayah of these twelve is refused; the function is
  // deliberately narrower than the route's reach so that a future per-ayah resolver reopens the rest.
  assert.equal(
    manualQuranFilmRefusal({ surahId, ayahNumber: 2 }),
    null,
    `the rule is ayah 1 for surah ${surahId}; the route reaches the same refusal through the resolved id`,
  );
}

// A surah the worker does not own is open at every ayah. This is the manual path's real value, and the guard
// must not be the thing that closes it.
for (const surahId of [2, 4, 17, 18, 30, 36, 62, 67, 78, 99]) {
  assert.equal(
    manualQuranFilmRefusal({ surahId, ayahNumber: 1 }),
    null,
    `surah ${surahId} is not in the worker's catalogue and must not be refused`,
  );
  assert.equal(manualQuranFilmNotice({ surahId, ayahNumber: 1 }), null, `surah ${surahId} says nothing in the studio`);
}
assert.equal(manualQuranFilmRefusal({ surahId: 104, ayahNumber: 1 }), null, "104 is on disk but outside the catalogue, so the worker cannot film it");
assert.equal(manualQuranFilmRefusal({ surahId: 0, ayahNumber: 1 }), null, "a request with no surah is not this rule's business");
assert.equal(manualQuranFilmRefusal({ surahId: 1, ayahNumber: 0 }), null, "ayah 0 is not ayah 1 and is left to the ayah validation");

// The refusal has to say what actually happens, because an operator who picked ayah 5 would otherwise read
// about ayah 1 and think the system had misread the request.
const refusal = String(manualQuranFilmRefusal({ surahId: 1, ayahNumber: 1 }));
assert.match(refusal, /سورة كاملة/, "the refusal says the path films a whole surah");
assert.match(refusal, /اختر سورة أخرى/, "and offers the alternative");

// The studio line fires for every ayah of a bundled surah, because every one of them produces the same film.
const noticeAyahOne = String(manualQuranFilmNotice({ surahId: 1, ayahNumber: 1 }));
const noticeAyahFive = String(manualQuranFilmNotice({ surahId: 1, ayahNumber: 5 }));
assert.equal(noticeAyahOne, noticeAyahFive, "the studio says the same true thing whichever ayah is picked");
assert.match(noticeAyahFive, /سيُرفض/, "and says the request will be refused");

// The collapse is upstream of the guard and has to stay visible: any quran pick resolves to ayah 1.
const sources = readFileSync("src/features/videos/services/video-sources.ts", "utf8");
assert.match(
  sources,
  /id: `quran:\$\{surahId\}:1`,/,
  "quranSource reports ayah 1 for every pick, which is what makes any bundled pick the worker's film",
);
assert.match(sources, /text: bundledQuranCardText\(/, "the card names the surah and its ayah range, never one verse");

// Both doors use the rule: the API refuses, the studio warns before the form is filled.
const route = readFileSync("src/app/api/admin/videos/create/route.ts", "utf8");
assert.match(route, /import \{ manualQuranFilmRefusal \}/, "the create route imports the rule");
assert.match(
  route,
  /const reference = \/\^quran:\(\\d\+\):\(\\d\+\)\$\/\.exec\(source\.id\);/,
  "the route reads the surah and ayah from the resolved source's own id",
);
assert.match(route, /if \(refusal\) \{\s*\n\s*return NextResponse\.json\(\s*\n\s*\{ error: refusal \},\s*\n\s*\{ status: 422/, "the refusal is a 422 with the reason as the error");

const studio = readFileSync("src/features/admin/video-studio/components/admin-video-studio-client.tsx", "utf8");
assert.match(studio, /import \{ manualQuranFilmNotice, quranDraftStepState, MANUAL_QURAN_PATH_UNAVAILABLE_AR \}/, "the studio imports the notice, the step state and the reason");
assert.match(studio, /manualQuranFilmNotice\(quranSelection\)/, "and renders the notice for a draft's selection");

// The case the panel measurement cannot reach: a request saved before the category closed. No account has one
// to open, so the shape is seeded here instead - a per-ayah source id and a verses.quran.com audio URL, both
// of which the resolver can no longer produce, which is what makes it a pre-change draft.
const preChangeDraft = {
  id: "3d0f9b1e-0000-4000-8000-000000000001",
  status: "pending",
  category: "quran",
  sourceId: "quran:1:3",
  content: {
    surahId: 1,
    ayahNumber: 3,
    audioUrl: "https://verses.quran.com/Alafasy/mp3/001003.mp3",
    audioSource: "quran-ayah-cdn",
    sourceType: "quran",
  },
};
const draftStep = quranDraftStepState({ category: preChangeDraft.category });
assert.equal(draftStep.pickerVisible, true, "the quran step still opens for a pre-change draft, so the request can be read");
assert.equal(draftStep.notice, MANUAL_QURAN_PATH_UNAVAILABLE_AR, "with the sentence sitting above the picker");
assert.equal(draftStep.submitRefused, true, "and send refused, rather than a 422 after a filled form");
// The id the API would resolve for that draft is quran:1:1 - the resolver ignores the picked ayah - and the
// guard refuses it. This is the same refusal, reached from the saved row rather than from a fresh pick.
assert.ok(manualQuranFilmRefusal({ surahId: 1, ayahNumber: 1 }), "re-submitting the pre-change draft is refused at the API too");
// A draft saved after the close has a different shape and must land in exactly the same place.
assert.deepEqual(
  quranDraftStepState({ category: "quran" }),
  { notice: MANUAL_QURAN_PATH_UNAVAILABLE_AR, pickerVisible: true, submitRefused: true },
  "a post-change quran draft is treated the same as a pre-change one",
);
// Every other category, and every empty shape a row can carry, is untouched by any of it.
for (const other of ["hadith", "dua", "adhkar", "story", "other", "", "  ", null, undefined]) {
  const state = quranDraftStepState({ category: other });
  assert.equal(state.pickerVisible, false, `category ${String(other)} must not open the quran step`);
  assert.equal(state.notice, null, `category ${String(other)} must carry no quran sentence`);
  assert.equal(state.submitRefused, false, `category ${String(other)} must not be refused by this rule`);
}

// The category is closed rather than deleted: the card keeps the reason where the button was, and the step
// that a saved draft still opens says the same thing before the operator touches a picker.
assert.match(MANUAL_QURAN_PATH_UNAVAILABLE_AR, /سورة كاملة/, "the reason says the path cannot film a verse");
assert.match(MANUAL_QURAN_PATH_UNAVAILABLE_AR, /رخصة موثّقة/, "and names what would reopen it");
assert.match(studio, /unavailable: MANUAL_QURAN_PATH_UNAVAILABLE_AR,/, "the quran card carries the reason, from the one constant");
assert.match(studio, /disabled=\{blocked\}/, "and the card is disabled rather than removed");
assert.match(studio, /blocked \? "غير متاح الآن" : item.badge/, "the badge says it is unavailable now");
assert.match(studio, /blocked \? item.unavailable : item.description/, "and the reason replaces the description in place");
assert.match(
  studio,
  /if \(quranDraft\.submitRefused\) return setError\(quranDraft\.notice \?\? MANUAL_QURAN_PATH_UNAVAILABLE_AR\);/,
  "the studio refuses before sending, with the same sentence the API returns",
);
// The refusal is decided by a function, not an inline comparison. An inline `return` narrows `category` for
// the rest of createRequest and turns every later quran branch into dead code the compiler rejects as
// TS2367 - which is how four quran branches came out of this function when the guard first landed.
const createRequestStart = studio.indexOf("async function createRequest()");
const createRequestBody = studio.slice(
  createRequestStart,
  studio.indexOf("\n  async function ", createRequestStart + 10),
);
assert.ok(createRequestStart > 0, "createRequest is still where the studio submits from");
assert.equal(
  (createRequestBody.match(/category === "quran"/g) ?? []).length,
  0,
  "createRequest never compares category to quran inline, so nothing in it is narrowed or dead",
);
assert.match(studio, /^type Category = "quran" \| "hadith" \| "story" \| "dua" \| "adhkar" \| "other";$/m, "quran stays in the union: the disabled card is rendered from it");

// A closed card must not be drawn as the chosen one: the gold border and gold icon are what selection looks
// like, so a closed card keeping them reads as picked at a glance and the badge has to fight the border.
assert.match(studio, /const active = !blocked && category === item.id;/, "a closed card is never styled as the chosen one");
assert.match(studio, /blocked\s*\n\s*\? "var\(--s-ink-faint\)"/, "its glyph takes the faint ink the panel's other disabled controls use");
assert.match(studio, /opacity: blocked \? 0\.9 : 1,/, "the card recedes without dimming the badge or the reason");
// And the studio must not open on the closed category, or the first thing an operator sees is a dead step.
assert.match(studio, /const DEFAULT_CATEGORY: Category =\s*\n\s*CATEGORIES\.find\(item => !item\.unavailable\)\?\.id \?\? "other";/, "the default category is one that can be sent");
assert.match(studio, /useState<Category>\(DEFAULT_CATEGORY\)/, "and the studio opens on it");
assert.match(studio, /const quranDraft = quranDraftStepState\(\{ category \}\);/, "one value drives the step, the sentence and the refusal");

console.log("quran manual film policy: the manual quran category is closed with its reason in place, ayah 1 of the twelve the worker owns is refused at the API, and every other surah stays open");
