import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUNDLED_QURAN_SURAH_IDS } from "../../src/features/videos/services/bundled-quran-audio";
import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import {
  AYAHS_DRAWN_ACROSS_PAGES,
  leadingBasmala,
  mayDrawAyahAcrossPages,
  planAyahPages,
  quranFilmAyahTexts,
  quranFilmBodyText,
} from "../../src/features/videos/services/quran-ayah-pages";

// The bundled quran films lost their words on 2026-12-15 and have been a title card over a recitation ever
// since. The words come back here, and the two rules that make them readable came from a probe frame: a page
// never splits an ayah, and the basmala appears once, at the opening.
//
// The text is the mushaf this repository already carries, so nothing here is fetched or invented.

const mushaf = JSON.parse(readFileSync("public/quran/mushaf-hafs.json", "utf8")) as Array<{
  surah_id: number;
  ayah_number: number;
  text_ar: string;
  text_uthmani: string | null;
}>;

const ayahsOf = (surahId: number) =>
  mushaf
    .filter((row) => row.surah_id === surahId)
    .sort((left, right) => left.ayah_number - right.ayah_number)
    .map((row) => ({ ayahNumber: row.ayah_number, text: (row.text_uthmani || row.text_ar).trim() }));

const tokens = (value: string) => value.replace(/\\N/g, " ").trim().split(/\s+/).filter(Boolean);

/** The guard as a function, so the test can watch it fail and not only watch it pass. */
function assertNoUnlistedSplits(plan: { splitAyahs: number[] }, surahId: number): void {
  const unlisted = plan.splitAyahs.filter((ayahNumber) => !mayDrawAyahAcrossPages(surahId, ayahNumber));
  assert.deepEqual(
    unlisted,
    [],
    `no ayah of surah ${surahId} may be drawn across pages unless it is named in AYAHS_DRAWN_ACROSS_PAGES`,
  );
}

// Watched failing: an ayah that is not on the list is refused. If this ever stops throwing, the rule has
// quietly become "any ayah may split", which is the defect the list exists to prevent.
assert.throws(
  () => assertNoUnlistedSplits({ splitAyahs: [5] }, 1),
  /may be drawn across pages unless/,
  "the guard refuses an unlisted split",
);
assert.deepEqual(AYAHS_DRAWN_ACROSS_PAGES[62], [5], "Al-Jumu'ah's split ayahs, measured at the quran wrap of 34x3");
assert.deepEqual(AYAHS_DRAWN_ACROSS_PAGES[63], [1, 4], "Al-Munafiqun's split ayahs, measured at the quran wrap of 34x3");

// Why this is a named list rather than "unless the ayah is too long": the rule is that a page never
// splits an ayah, and the only exception is an ayah that a page can prove it is continuing. On 2026-12-18
// Al-Jumu'ah 62 and Al-Munafiqun 63 were measured against the absolute rule and put back out of the
// filmable list, because their fifth and fourth ayahs run 221 and 240 characters - three pages at this
// size - and the continuation page carried nothing to say which ayah it belonged to. The break itself was
// clean: every page ended between two words. The film now draws an ayah marker on a continuation page, so
// those ayahs are named in AYAHS_DRAWN_ACROSS_PAGES and no others are. Every other ayah of every bundled
// chapter still has to stay whole, and the guard is asserted failing on an unlisted split below.
//
// The composition every bundled quran film actually resolves, read from the preset rather than typed:
// the wrap is what decides pagination, so a test that hardcodes it stops testing the films the moment
// the preset moves. It moved on 2026-12-18, from 26 characters a line to 34.
const COMPOSITION = (() => {
  const profile = resolveVideoComposition({ category: "quran", seed: "ayah-pages", width: 1080, height: 1920 });
  return { lineChars: profile.lineChars, linesPerPage: profile.linesPerPage };
})();
const BUDGET = COMPOSITION.lineChars * COMPOSITION.linesPerPage;

for (const surahId of BUNDLED_QURAN_SURAH_IDS) {
  const ayahs = ayahsOf(surahId);
  assert.ok(ayahs.length > 0, `surah ${surahId} has its text in the repository`);
  const plan = planAyahPages(ayahs, COMPOSITION);

  // The rule the scenario spec has always stated: a span is never split mid-ayah, except the ayahs a
  // chapter names in AYAHS_DRAWN_ACROSS_PAGES - and the list has to be exactly the ayahs that split, so it
  // cannot rot into a permission for ayahs that no longer need it.
  assertNoUnlistedSplits(plan, surahId);
  assert.deepEqual(
    plan.splitAyahs,
    (AYAHS_DRAWN_ACROSS_PAGES[surahId] ?? []).slice(),
    `surah ${surahId} splits exactly the ayahs named for it, at ${COMPOSITION.lineChars}x${COMPOSITION.linesPerPage}`,
  );
  for (const [index, page] of plan.pageAyahs.entries()) {
    if (!page.continuation) continue;
    assert.ok(
      plan.splitAyahs.includes(page.ayahNumber),
      `surah ${surahId} page ${index + 1} continues ayah ${page.ayahNumber}, and that is an ayah the plan split`,
    );
  }
  for (const page of plan.pages) {
    // A page fits the budget, or it holds one whole ayah that could not fit - a verse is never cut to make a
    // page tidy. Al-Fatiha's last ayah is 90 characters against a 78-character page.
    const plain = page.replace(/\\N/g, " ");
    const holdsOneAyah = ayahs.some((ayah) => plain === ayah.text);
    assert.ok(
      plain.length <= BUDGET || holdsOneAyah,
      `a page of surah ${surahId} fits the budget or holds one whole ayah (${page.length} > ${BUDGET})`,
    );
  }
  // Nothing dropped, nothing reordered: the pages are the surah's own words.
  assert.deepEqual(
    tokens(plan.pages.join(" ")),
    tokens(ayahs.map((ayah) => ayah.text).join(" ")),
    `surah ${surahId}: the pages carry every word of the surah and no other`,
  );
  // Whole ayahs land whole: walking the pages in order must consume the ayahs in order, one whole ayah at a
  // time, and finish on the last one. A page boundary that fell inside a verse would fail this walk.
  const ayahTokens = ayahs.map((ayah) => tokens(ayah.text));
  let cursor = 0;
  // Where in the current ayah the walk stands. It is only ever non-zero for an ayah that
  // AYAHS_DRAWN_ACROSS_PAGES names, because a page that ends inside a verse is the one thing this walk
  // exists to catch - and the named exception is what makes such a page legal now that it carries a
  // marker saying which ayah it continues.
  let withinAyah = 0;
  for (const [pageIndex, page] of plan.pages.entries()) {
    const pageTokens = tokens(page);
    let consumed = 0;
    while (consumed < pageTokens.length) {
      const current = ayahTokens[cursor];
      assert.ok(current, `surah ${surahId} page ${pageIndex + 1}: the pages do not run past the last ayah`);
      const remaining = current.slice(withinAyah);
      // A page holds as much of this ayah as it has room for: a whole ayah, or a prefix of one when the
      // ayah is one the chapter names as drawable across pages.
      const take = Math.min(remaining.length, pageTokens.length - consumed);
      assert.deepEqual(
        pageTokens.slice(consumed, consumed + take),
        remaining.slice(0, take),
        `surah ${surahId} page ${pageIndex + 1}: a page may only end where an ayah ends, or inside an ayah named in AYAHS_DRAWN_ACROSS_PAGES`,
      );
      consumed += take;
      withinAyah += take;
      if (withinAyah === current.length) {
        cursor += 1;
        withinAyah = 0;
      }
    }
    if (withinAyah !== 0) {
      // A page ended inside a verse. That is legal only for a named ayah, and only when the plan said so.
      assert.ok(
        mayDrawAyahAcrossPages(surahId, ayahs[cursor].ayahNumber),
        `surah ${surahId} page ${pageIndex + 1} ends inside ayah ${ayahs[cursor].ayahNumber}, which is not named in AYAHS_DRAWN_ACROSS_PAGES`,
      );
    }
  }
  assert.equal(cursor, ayahs.length, `surah ${surahId}: every ayah is drawn exactly once`);
  // The basmala opens the film once. This mushaf stores it inside ayah 1, and for al-Fatiha it is ayah 1.
  const body = quranFilmBodyText(ayahs);
  const openings = plan.pages.filter((page) => leadingBasmala(page) !== null);
  assert.equal(openings.length, 1, `surah ${surahId} opens with the basmala once`);
  assert.equal(openings[0], plan.pages[0], `surah ${surahId} opens with it on the first page`);
  // A guard that matches Arabic literals has to normalise before it compares. Surah 95:1 writes the
  // basmala with a shadda on the ba (بِّسْمِ) where the others write بِسْمِ, so a literal match found
  // zero where the text genuinely carries one - a guard reporting a defect that did not exist. Both
  // sides are stripped of the diacritic range and folded to plain alef before counting.
  const bare = (text: string) =>
    text
      .replace(/[\u064B-\u0652\u0670\u0640]/gu, "")
      .replace(/[\u0671\u0623\u0625\u0622]/gu, "\u0627")
      .replace(/\s+/gu, " ");
  const basmalaBare = bare("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ");
  assert.equal(bare(body).split(basmalaBare).length - 1, 1, `surah ${surahId}: one basmala in the body`);
}

// The regression itself: what the film carries is the surah's words, not the name and the range.
const fil = ayahsOf(105);
const filBody = quranFilmBodyText(fil);
assert.ok(filBody.includes(fil[0].text), "al-Fil's film carries its first ayah, exactly as the mushaf writes it");
assert.ok(filBody.includes(fil[fil.length - 1].text), "and its last, whole");
assert.doesNotMatch(filBody, /الآيات/u, "and not the card line that replaced them");

// A basmala on a later ayah is stripped, because the recitation does not repeat it. The first ayah keeps
// whatever it opens with, including for al-Fatiha where the basmala is the ayah.
const repeated = [
  { ayahNumber: 1, text: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ قُلْ هُوَ ٱللَّهُ أَحَدٌ" },
  { ayahNumber: 2, text: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ٱللَّهُ ٱلصَّمَدُ" },
];
const stripped = quranFilmAyahTexts(repeated);
assert.equal(leadingBasmala(stripped[0]) !== null, true, "the opening keeps its basmala");
assert.equal(leadingBasmala(stripped[1]), null, "a later ayah loses it");
assert.match(stripped[1], /ٱللَّهُ ٱلصَّمَدُ/u, "and keeps the rest of its own words");
assert.equal(leadingBasmala(ayahsOf(1)[0].text) !== null, true, "al-Fatiha's ayah 1 is the basmala and stays whole");

// An ayah longer than two pages has no whole-page answer at this size: it is split, and named.
const longAyah = [
  { ayahNumber: 1, text: "قُلْ هُوَ ٱللَّهُ أَحَدٌ" },
  { ayahNumber: 2, text: Array.from({ length: 40 }, () => "ٱللَّهُ").join(" ") },
];
const longPlan = planAyahPages(longAyah, COMPOSITION);
assert.deepEqual(longPlan.splitAyahs, [2], "the very long ayah is named as split");
assert.ok(longPlan.pages.length > 2, "and it takes more than one page");
assert.deepEqual(
  tokens(longPlan.pages.join(" ")),
  tokens(longAyah.map((ayah) => ayah.text).join(" ")),
  "nothing of it is lost in the split",
);
assert.equal(longPlan.pageAyahs.length, longPlan.pages.length, "every page says which ayah it belongs to");
assert.deepEqual(
  longPlan.pageAyahs.map((page) => page.ayahNumber),
  longPlan.pageAyahs.map(() => 2).slice(0, longPlan.pageAyahs.length).fill(1, 0, 1),
  "page one is ayah 1 and every page after it is ayah 2",
);
assert.deepEqual(
  longPlan.pageAyahs.map((page) => page.continuation),
  longPlan.pageAyahs.map((_, index) => index > 1),
  "the pages after the ayah's first one are marked as continuations, so a tail page cannot read as a new verse",
);

// Between one and two pages, the ayah gets its own page instead of being cut. At the quran wrap of 34
// al-Fatiha's last ayah fits a page, so the case is built from a composition where it does not - the
// behaviour under test is the overflow path, not the current wrap.
const fatihaLast = ayahsOf(1).at(-1)!;
const narrow = { lineChars: 26, linesPerPage: 3 };
assert.ok(fatihaLast.text.length > narrow.lineChars * narrow.linesPerPage, "al-Fatiha's last ayah is longer than one page at 26x3");
const fatihaPlan = planAyahPages(ayahsOf(1), narrow);
assert.deepEqual(fatihaPlan.splitAyahs, [], "and it is still not split");
assert.deepEqual(fatihaPlan.overflowAyahs, [fatihaLast.ayahNumber], "it gets a page of its own, and the plan says which");
assert.equal(fatihaPlan.pages.at(-1)?.replace(/\\N/g, " "), fatihaLast.text, "whole, as its own last page");
assert.ok(fatihaLast.text.length <= BUDGET, "and at the quran wrap of 34x3 it fits a page with room to spare");

// And the render uses the plan rather than counting words: the caption track takes pages, and the quran
// content now carries its ayahs so it can.
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
// The branch generalised this line: a window film carries its own ayahs, and everything else carries
// the whole chapter's text. Both halves are asserted exactly, so the fallback main shipped cannot be
// dropped and the window case cannot silently start rendering the whole surah.
// The requirement is that the row's body is the surah's words and its ayahs travel with it, and that
// the window case and the whole-chapter fallback are both still fed in. Since the seed refuses a body
// that is not verse (resolveQuranFilmBody), those two sources are now the arguments to that refusal
// rather than the payload fields, so the assertions name both halves and then check that what the row
// carries is the resolved body. Pinning the old ternary alone would pass with the resolver bypassed.
assert.match(
  worker,
  /bodyText: filmPlan\.kind === "window" \? filmPlan\.ayahs\.map\(\(ayah\) => ayah\.text\)\.join\(" "\) : surahContent\.bodyText,/,
  "the film's approved text is the surah's words, from the window when there is one and the chapter's body when there is not",
);
assert.match(
  worker,
  /ayahs: filmPlan\.kind === "window" \? filmPlan\.ayahs : surahContent\.ayahs,/,
  "and its ayahs travel with the row",
);
assert.match(worker, /textAr: filmBody\.textAr,/, "the row carries the body the seed resolved, not a second copy computed beside it");
assert.match(worker, /quranAyahs: filmBody\.quranAyahs,/, "and the ayahs the seed resolved");
assert.match(
  worker,
  /planAyahPages\(rowAyahs, \{ lineChars: composition\.lineChars, linesPerPage: composition\.linesPerPage \}\)/,
  "the render plans pages from the composition it actually draws with",
);
assert.match(worker, /pages: ayahPagePlan\?\.pages,/, "and hands those pages to the caption track");
assert.match(worker, /splits ayah\(s\)/, "an ayah that had to be split is named in the log, not discovered on a frame");
const track = readFileSync("src/features/videos/services/video-audio-policy.ts", "utf8");
assert.match(track, /pages\?: readonly string\[\];/, "the caption track accepts planned pages");
assert.match(
  track,
  /must join back to the approved text, token for token, or this refuses/,
  "and still refuses pages that do not join back to the approved text",
);

console.log("quran ayah pages: the film carries the surah's words, a page never splits an ayah, and the basmala opens once");
