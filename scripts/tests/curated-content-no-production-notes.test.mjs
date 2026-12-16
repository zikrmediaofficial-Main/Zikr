import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Rule 8: anything that reaches a reader addresses the reader.
 *
 * The case that motivated it: on 2026-12-15 an adhkar video published with the production
 * note «فيديو تجميعي يشرح فكرة ورد الصباح والمساء...» drawn on the card where the dhikr
 * should be, and printed in the description. The note was a message to a producer that
 * reached a viewer because nothing distinguished the two.
 *
 * The guard covers the fields a card or a listing shows: the titles, the summaries, the
 * excerpt and the description. It deliberately does not scan the article body - an
 * editorial piece may legitimately write about a video, and a scan that failed on that
 * would be turned off within a week. Body prose stays a review question, and saying so
 * here is cheaper than a guard nobody trusts.
 *
 * The boilerplate «فيديو آلي لذكر مأثور مع المصدر والدرجة المسجلة في مكتبة ذِكر.» is NOT a
 * marker: it is published deliberately on the site's own video cards. Only the shapes that
 * describe the work rather than the subject are.
 */

const CONTENT_DIR = "content/articles";
const SCANNED_FIELDS = ["title_ar", "title_en", "summary_ar", "summary_en", "excerpt", "description"];

const PRODUCTION_NOTE_MARKERS = [
  /فيديو\s+تجميعي/, // "a compilation video" - describes the artefact
  /يشرح\s+فكرة/, // "explains the idea of" - a note to whoever builds it
  /يعرض\s+الفضل\s+بصياغة/, // "presents the virtue in the wording of" - production instruction
  /(?:ال)?فيديو\s+(?:يشرح|يعرض|يوضح|يذكر)\s+/, // any "the video explains/shows/mentions"
  /production\s+note/i,
  /\bTODO\b/,
  /\bFIXME\b/,
];

function markerIn(value) {
  if (typeof value !== "string") return null;
  for (const marker of PRODUCTION_NOTE_MARKERS) {
    if (marker.test(value)) return marker.source;
  }
  return null;
}

const files = readdirSync(CONTENT_DIR).filter((name) => name.endsWith(".json"));
assert.ok(files.length > 0, "no article files found; this guard would pass on an empty directory");

const offenders = [];
let fieldsChecked = 0;
for (const file of files) {
  const article = JSON.parse(readFileSync(join(CONTENT_DIR, file), "utf8"));
  for (const field of SCANNED_FIELDS) {
    if (!(field in article)) continue;
    fieldsChecked += 1;
    const marker = markerIn(article[field]);
    if (marker) offenders.push({ file, field, marker, value: String(article[field]).slice(0, 120) });
  }
}

assert.ok(fieldsChecked > 0, "no scanned fields found; this guard would pass on files with different keys");
assert.deepEqual(
  offenders,
  [],
  "a reader-facing field carries a production note:\n" +
    offenders.map((row) => `  ${row.file} ${row.field} matched /${row.marker}/: ${row.value}`).join("\n"),
);

// The marker list must be able to fail: a guard whose patterns match nothing is decoration.
const planted = "فيديو تجميعي يشرح فكرة ورد الصباح والمساء";
assert.ok(markerIn(planted), "the marker list does not catch the case that motivated it");
assert.equal(markerIn("فيديو آلي لذكر مأثور مع المصدر والدرجة المسجلة في مكتبة ذِكر."), null,
  "the deliberate viewer-facing boilerplate must not be a marker");

console.log(`curated-content-no-production-notes: ${files.length} files, ${fieldsChecked} fields checked, 0 production notes`);
