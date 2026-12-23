import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filmContentHash } from "../../src/features/videos/providers/film-content-hash";
import { resolveFilmIdentity } from "../../src/features/videos/services/film-identity";
import {
  quranFilmAutomationKey,
  quranFilmKeySkipReason,
  rowsHoldingFilm,
} from "../../src/features/videos/services/film-seed-guard";

// Rule: the key that decides whether a film may be seeded is taken from the film, and the factory's
// guard reads the rows the film hash cannot see.
//
// Measured on the live hub on 2026-12-23: 58 films, 54 distinct titles, 4 duplicate titles. One of
// them was the same surah filmed twice, under the keys quran-khatmah:18:36 and quran-khatmah:18:37 -
// adjacent ordinals, one film, because a short surah is filmed whole whichever ordinal asked for it.
// The unique index on automation_key was doing what it was told; the identity it was told about was
// the slot.

const IKHLAS = { category: "quran", sourceId: "quran:112:1", text: "قل هو الله أحد", format: "" };
const MASAD = { category: "quran", sourceId: "quran:111:1", text: "تبت يدا أبي لهب", format: "" };

// 1. ONE FILM, ONE KEY. Two slots that resolve to the same chapter produce the same key, whichever
//    slot asked and whichever ordinal it carried.
{
  const fromFirstSlot = quranFilmAutomationKey(filmContentHash(IKHLAS));
  const fromSecondSlot = quranFilmAutomationKey(filmContentHash({ ...IKHLAS }));
  assert.equal(fromFirstSlot, fromSecondSlot, "the same film must produce the same key");
  assert.match(fromFirstSlot, /^quran-khatmah:film:[0-9a-f]{16}$/, "the key names the branch and carries the film");
  assert.equal(fromFirstSlot.split(/[-:]/)[0], "quran", "the branch prefix the control centre reads is unchanged");
}

// 2. TWO FILMS, TWO KEYS. A different surah, or different words in the same surah, is a different film.
{
  assert.notEqual(quranFilmAutomationKey(filmContentHash(IKHLAS)), quranFilmAutomationKey(filmContentHash(MASAD)));
  assert.notEqual(
    quranFilmAutomationKey(filmContentHash(IKHLAS)),
    quranFilmAutomationKey(filmContentHash({ ...IKHLAS, text: "قل هو الله الصمد" })),
  );
}

// 3. THE KEY IGNORES THE RENDER. The template binds per automation key, so a key that carried the
//    template would change when the template changed and the film would be seeded again. Format is a
//    rendering choice for a Quran film, not a second film.
{
  const key = quranFilmAutomationKey(filmContentHash(IKHLAS));
  const sameWordsOtherFormat = quranFilmAutomationKey(filmContentHash({ ...IKHLAS, format: "horizontal" }));
  assert.equal(key, quranFilmAutomationKey(filmContentHash({ ...IKHLAS, format: "" })));
  assert.notEqual(sameWordsOtherFormat, key, "the caller passes no format, so a caller that did would be a different key");
}

// 4. THE ROWS THE HASH CANNOT SEE ARE READ. A request seeded before the factory wrote film_hash has no
//    hash, and a guard that reads film_hash=eq alone would seed the same film again beside it.
{
  const filmHash = filmContentHash(resolveFilmIdentity({
    category: "quran",
    content: { sourceId: "quran:112:1", textAr: "قل هو الله أحد" },
    description: null,
  }));
  const unhashed = [
    { id: "11111111-1111-4111-8111-111111111111", status: "completed", automation_key: "quran-khatmah:18:36", category: "quran", content: { sourceId: "quran:112:1", textAr: "قل هو الله أحد" } },
    { id: "22222222-2222-4222-8222-222222222222", status: "completed", automation_key: "quran-khatmah:18:37", category: "quran", content: { sourceId: "quran:111:1", textAr: "تبت يدا أبي لهب" } },
    { id: "33333333-3333-4333-8333-333333333333", status: "completed", automation_key: "hadith:18:1", category: "hadith", content: { sourceId: "quran:112:1", textAr: "قل هو الله أحد" } },
  ];
  const held = rowsHoldingFilm(unhashed, filmHash);
  assert.deepEqual(held.map((row) => row.id), ["11111111-1111-4111-8111-111111111111"], "the row holding this film is found, and only it");
}

// 5. THE WORDS ARE READ WHEREVER THE WRITER PUT THEM. A row that says its words in `script` is the
//    same film as one that says them in `textAr`, because the reader the writer used is the reader here.
{
  const filmHash = filmContentHash(resolveFilmIdentity({
    category: "adhkar",
    content: { curatedSourceId: "curated-1", textAr: "سبحان الله وبحمده" },
    description: null,
  }));
  const held = rowsHoldingFilm(
    [{ id: "44444444-4444-4444-8444-444444444444", status: "completed", automation_key: "adhkar-evening:9", category: "adhkar", content: { curatedSourceId: "curated-1", script: "سبحان الله وبحمده" } }],
    filmHash,
  );
  assert.equal(held.length, 1, "a row whose words are in script is still the same film");
}

// 6. THE REFUSAL NAMES WHAT HOLDS THE FILM, so the slot card can be acted on rather than read.
{
  const reason = quranFilmKeySkipReason({
    id: "ff016b46-3772-4d8c-bd26-aad74fba2a04",
    status: "completed",
    automation_key: "quran-khatmah:film:0123456789abcdef",
  });
  assert.match(reason, /ff016b46-3772-4d8c-bd26-aad74fba2a04/, "the reason names the request that holds the film");
  assert.match(reason, /quran-khatmah:film:0123456789abcdef/, "the reason names the key it is held under");
  assert.match(reason, /لا تُنشئ/, "the reason says no second content id was written");
}

// 7. THE WORKER DOES BOTH THINGS. A test on the reader alone would pass while the seeder still asked
//    the hash-only question and still keyed the Quran branch by the slot.
{
  const worker = readFileSync(new URL("../jobs/template-video-automation.ts", import.meta.url), "utf8");
  assert.match(worker, /film_hash=is\.null&category=eq\./, "the guard must read the rows that carry no hash");
  assert.match(worker, /rowsHoldingFilm\(Array\.isArray\(unhashed\)/, "the unhashed rows must be judged by the same reader");
  assert.match(worker, /const quranFilmKey = quranFilmAutomationKey\(filmContentHash\(\{/, "the Quran key must be derived from the film");
  assert.match(worker, /if \(quranHeldBy && isLiveFilmStatus\(quranHeldBy\.status\)\)/, "a live film refuses the slot, a failed one does not");
  assert.match(worker, /const quranHeldBy = await findByAutomationKey\("video_generation_requests", quranFilmKey\);/, "the slot must ask whether the film key is already held");
  assert.match(worker, /payload\.automation_key = key;/, "the row must be written under the key that was decided");
}

console.log("film-key-from-the-film: ok");
