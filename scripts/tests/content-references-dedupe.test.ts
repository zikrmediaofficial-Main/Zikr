import assert from "node:assert/strict";
// Imported from the pure module, not the component: the component reads the request locale
// from a server-only module, and a test that imports it cannot load outside a server render.
import { getContentReferences } from "../../src/lib/content/references";

/**
 * The prophet pages store the same references many times over (musa 354 rows for 12 distinct
 * passages). The read side collapses them, because the passages are right and only the list
 * is unusable: 354 rows where 12 are distinct buries the references a reader came for.
 */
const reference = (locator: string, url: string, title = "القرآن الكريم — مواضع قصة النبي") => ({
  title_ar: title,
  source_type: "quran" as const,
  url,
  locator_ar: locator,
});

const stored = {
  references: [
    reference("السورة 20، الآيات 9–98", "https://quran.com/20/9-98"),
    reference("السورة 20، الآيات 9–98", "https://quran.com/20/9-98"),
    reference("السورة 20، الآيات 9–98", "https://quran.com/20/9-98"),
    reference("السورة 7، الآيات 103–160", "https://quran.com/7/103-160"),
    reference("السورة 7، الآيات 103–160", "https://quran.com/7/103-160"),
    // A different passage from the same surah is a different reference, not a duplicate.
    reference("السورة 7، الآيات 59–64", "https://quran.com/7/59-64"),
  ],
};

const collapsed = getContentReferences(stored);
assert.equal(collapsed.length, 3, `expected 3 distinct references, got ${collapsed.length}`);
assert.deepEqual(
  collapsed.map((item) => item.url),
  ["https://quran.com/20/9-98", "https://quran.com/7/103-160", "https://quran.com/7/59-64"],
);

// Nothing stored, nothing rendered, and a page with no metadata does not throw.
assert.deepEqual(getContentReferences({}), []);
assert.deepEqual(getContentReferences(null), []);
assert.deepEqual(getContentReferences({ references: "not an array" }), []);

// Rows that are not references at all are dropped before the collapse.
assert.equal(
  getContentReferences({ references: [...stored.references, { title: "no source type" }] }).length,
  3,
);

console.log("content-references-dedupe: ok (354-style lists collapse to their distinct passages)");
