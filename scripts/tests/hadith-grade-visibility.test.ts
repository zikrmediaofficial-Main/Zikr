import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { cleanHadithGrade, degreeBadge } from "../../src/features/hadith/types/hadith";

/**
 * The public hadith pages must show the degree and its grader, and must never dress the
 * corpus placeholder up as a grade. 2026-12-10: 35,663 of 36,370 published rows carried
 * «غير مذكور في سجل المصدر» and the public queries did not select the grade column at all.
 */

assert.equal(cleanHadithGrade("صحيح — صحيح مسلم 1162"), "صحيح — صحيح مسلم 1162");
assert.equal(cleanHadithGrade("  حسن صحيح — الترمذي  ")?.trim(), "حسن صحيح — الترمذي");
assert.equal(cleanHadithGrade("غير مذكور في سجل المصدر"), undefined, "the Arabic placeholder is not a grade");
assert.equal(cleanHadithGrade("Not provided in source dataset"), undefined, "the English placeholder is not a grade");
assert.equal(cleanHadithGrade(null), undefined);
assert.equal(cleanHadithGrade("   "), undefined);

const service = stripComments(readFileSync("src/features/hadith/services/hadith.ts", "utf8"));
const publicSelects = service.match(/\/rest\/v1\/hadiths\?select=[^`"]+/g) ?? [];
assert.ok(publicSelects.length >= 2, "expected the public hadith queries");
// The prerender target list names ids and nothing else: it feeds the build's path list, not a page, so a
// grade there would be a column fetched only to be thrown away. Every query that can reach a reader still
// has to carry grade_ar, and the display queries are asserted to still exist.
const TARGET_LIST = /^\/rest\/v1\/hadiths\?select=hadith_number,hadith_books\(slug\)&published=eq\.true&order=id\.asc&limit=/;
const displaySelects = publicSelects.filter((query) => !TARGET_LIST.test(query));
assert.ok(displaySelects.length >= 1, "expected at least one query that reaches a reader");
for (const query of displaySelects) {
  assert.ok(query.includes("grade_ar"), `public hadith query must select grade_ar: ${query}`);
  assert.ok(query.includes("grade_en"), `public hadith query must select grade_en: ${query}`);
}

const detailPage = stripComments(readFileSync("src/app/(ar)/hadith/[book]/[id]/page.tsx", "utf8"));
assert.ok(detailPage.includes("h.gradeAr"), "the detail page must render the Arabic degree");
// The copy moved to the bilingual catalogue; the page must use the key and the
// catalogue must carry it, so the "no degree recorded" state is still stated.
assert.ok(
  detailPage.includes("hadith.page.the-degree-of-this-hadith-is-not-recorded"),
  "a hadith with no recorded degree must say so instead of showing nothing",
);
assert.ok(
  stripComments(readFileSync("src/lib/i18n/messages.ts", "utf8")).includes("غير مسجّلة في المصدر"),
  "the catalogue must carry the no-degree copy in Arabic",
);
assert.ok(
  !detailPage.includes("غير مذكور في سجل المصدر"),
  "the corpus placeholder must never reach the page as a grade",
);

const mapSource = service.slice(service.indexOf("function mapDbHadith"), service.indexOf("async function getOfflineHadithBooks"));
assert.ok(mapSource.includes("cleanHadithGrade(hadith.grade_ar)"), "mapping must filter the Arabic grade");
assert.ok(mapSource.includes("cleanHadithGrade(hadith.grade_en)"), "mapping must filter the English grade");

/**
 * 2026-12-10, the user's ruling: «اكتب ضعيفة جنب اسمه». A weak hadith stays published and is
 * labelled beside its own name; where the graders split, the label says so and does not pick a
 * winner; a row nobody disputes stays clean.
 */
assert.equal(degreeBadge("ضعيف — شعيب الأرناؤوط · ضعيف — الألباني"), "weak", "all graders weak");
assert.equal(degreeBadge("ضعيف جدًا — الألباني · ضعيف — زبير علي زئي"), "weak", "very weak is still weak");
assert.equal(
  degreeBadge("حسن صحيح — الألباني · ضعيف — شعيب الأرناؤوط"),
  "disputed",
  "weak against acceptable is a dispute",
);
assert.equal(degreeBadge("صحيح — الألباني · صحيح لغيره — شعيب الأرناؤوط"), null, "all acceptable stays clean");
assert.equal(degreeBadge("حسن صحيح — الترمذي · صحيح — الألباني"), null, "hasan versus sahih is not a dispute");
assert.equal(degreeBadge("صحيح — ضمن صحيح البخاري"), null, "the Bukhari verdict stays clean");
assert.equal(degreeBadge(undefined), null);
assert.equal(degreeBadge("غير مذكور في سجل المصدر"), null, "the placeholder raises no label");

// The row is rendered by the listing component both routes render, so the assertion reads the file
// that draws it. Fourth assertion on this pull request to pin an identifier to a file the identifier
// moved out of; the property is what matters, not the path.
const listingRows = stripComments(readFileSync("src/features/hadith/components/hadith-book-listing.tsx", "utf8"));
assert.ok(listingRows.includes("h.degreeBadge"), "the listing row must render the degree badge");
const listingPage = stripComments(readFileSync("src/app/(ar)/hadith/[book]/page.tsx", "utf8"));
assert.ok(listingPage.includes("HadithBookListing"), "and the book page must render that listing");
// The badge label lives in the catalogue now; the Arabic must still be ضعيف, per
// the user's ruling that a weak hadith stays visible and labelled next to its name.
assert.ok(
  listingPage.includes("hadith.page.weak") || stripComments(readFileSync("src/lib/i18n/messages.ts", "utf8")).includes('ar: "ضعيف"'),
  "the listing badge must read ضعيف",
);
assert.ok(
  stripComments(readFileSync("src/lib/i18n/messages.ts", "utf8")).includes("اختلاف في الدرجة"),
  "a split must read اختلاف في الدرجة",
);
assert.ok(detailPage.includes("h.degreeBadge"), "the detail header must render the degree badge");
assert.ok(
  mapSource.includes("degreeBadge(cleanHadithGrade(hadith.grade_ar))"),
  "the badge must be derived from the recorded grade, not stored separately",
);

console.log("Hadith degree visibility contracts passed.");
