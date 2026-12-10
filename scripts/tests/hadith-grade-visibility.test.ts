import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanHadithGrade } from "../../src/features/hadith/types/hadith";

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

const service = readFileSync("src/features/hadith/services/hadith.ts", "utf8");
const publicSelects = service.match(/\/rest\/v1\/hadiths\?select=[^`"]+/g) ?? [];
assert.ok(publicSelects.length >= 2, "expected the public hadith queries");
for (const query of publicSelects) {
  assert.ok(query.includes("grade_ar"), `public hadith query must select grade_ar: ${query}`);
  assert.ok(query.includes("grade_en"), `public hadith query must select grade_en: ${query}`);
}

const detailPage = readFileSync("src/app/(ar)/hadith/[book]/[id]/page.tsx", "utf8");
assert.ok(detailPage.includes("h.gradeAr"), "the detail page must render the Arabic degree");
assert.ok(
  detailPage.includes("غير مسجّلة في المصدر"),
  "a hadith with no recorded degree must say so instead of showing nothing",
);
assert.ok(
  !detailPage.includes("غير مذكور في سجل المصدر"),
  "the corpus placeholder must never reach the page as a grade",
);

const mapSource = service.slice(service.indexOf("function mapDbHadith"), service.indexOf("async function getOfflineHadithBooks"));
assert.ok(mapSource.includes("cleanHadithGrade(hadith.grade_ar)"), "mapping must filter the Arabic grade");
assert.ok(mapSource.includes("cleanHadithGrade(hadith.grade_en)"), "mapping must filter the English grade");

console.log("Hadith degree visibility contracts passed.");
