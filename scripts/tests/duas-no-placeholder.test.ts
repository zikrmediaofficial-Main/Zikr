/**
 * A supplication page carries a supplication.
 *
 * Twenty entries in the `zikr-dua-expansion` series shipped with `text_en: "Original Arabic
 * supplication for educational use."` and `source_en: "Editorial source note"`. A reader on the
 * English side was shown a meta-sentence where the supplication should be, and `source_ar` on
 * several of them was an instruction to a future editor ("check the transmitted wording before
 * quoting literally") rendering on the page as though it were a citation.
 *
 * The rule the pass settled: an entry either carries a transmitted supplication, cited, with
 * nothing added inside it, or a composition presented as a composition. This asserts the shape,
 * not the wording.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

type Row = {
  slug: string;
  published?: boolean;
  text_en?: string | null;
  source_en?: string | null;
  source_ar?: string | null;
  metadata?: Record<string, unknown> | null;
};

const rows = JSON.parse(
  readFileSync("public/offline-content/v1/duas.json", "utf8")
) as Row[];

const live = rows.filter((row) => row.published !== false);
assert.ok(live.length > 30, "the dua surface lost entries");

const PLACEHOLDER = /original arabic supplication|editorial source note|prepared for educational use/i;
const EDITOR_NOTE = /يُراجع|يُراجَع|تتضمن الصياغة معنى مأثورًا/;

for (const row of live) {
  assert.ok(row.text_en?.trim(), `${row.slug} has no English text`);
  assert.ok(
    !PLACEHOLDER.test(row.text_en!),
    `${row.slug} still ships a placeholder as its English text: ${row.text_en}`
  );
  assert.ok(
    !PLACEHOLDER.test(row.source_en ?? ""),
    `${row.slug} still ships a placeholder source: ${row.source_en}`
  );
  assert.ok(
    !EDITOR_NOTE.test(row.source_ar ?? ""),
    `${row.slug} renders an editor's note as its source: ${row.source_ar}`
  );

  // The declaration is required of the series this pass rewrote. The older entries predate it and
  // carry their citation in source_ar alone, which is honest without the flag.
  if (!row.slug.startsWith("zikr-dua-expansion-")) continue;

  const metadata = row.metadata ?? {};
  const composed = metadata.composition === true;
  if (!composed) {
    assert.equal(
      metadata.transmitted,
      true,
      `${row.slug} is neither marked transmitted nor labelled a composition`
    );
    assert.ok(
      /Quran|Bukhari|Muslim|Tirmidhi|Ibn Majah|Abu Dawud|Nasa|Malik|Ahmad/i.test(row.source_en ?? ""),
      `${row.slug} is marked transmitted but its source names no collection or verse`
    );
  } else {
    assert.ok(
      /composed by/i.test(row.source_en ?? ""),
      `${row.slug} is a composition but its source does not say so`
    );
  }
}
