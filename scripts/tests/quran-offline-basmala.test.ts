/**
 * The basmala is a header, not part of ayah 1.
 *
 * The stored text carries the basmala merged into ayah 1 of every surah opening except 1 and 9.
 * The mushaf page renders it as its own element, so a reader never sees it inside the ayah, but the
 * offline export has no such element: if the merge survives into ayahs.json, anything that counts
 * or indexes words off that file is four words out at the head of 112 surahs, and a word-level
 * caption highlights the wrong word.
 *
 * This pins the exported file and the exporter's rule together, because a regeneration is exactly
 * how the offset would come back.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The first ayah of the file carries a byte-order mark in the stored text, so it is removed here
// rather than being allowed to make a correct value look wrong.
const strip = (value: string) =>
  value
    .replace(/\uFEFF/g, "")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u06DD\u08D3-\u08FF]/g, "");
const BASMALA = strip("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ");

const raw = JSON.parse(readFileSync("public/offline-content/v1/ayahs.json", "utf8"));
const rows: Array<Record<string, unknown>> = Array.isArray(raw) ? raw : raw.data ?? raw.ayahs;
assert.ok(rows.length > 6000, "ayahs.json should hold the whole mushaf");

const firstAyah = new Map<number, string>();
for (const row of rows) {
  const surah = Number(row.surah_id ?? row.s);
  const ayah = Number(row.ayah_number ?? row.a);
  if (ayah !== 1) continue;
  firstAyah.set(surah, String(row.text_uthmani ?? row.text ?? row.t ?? ""));
}
assert.equal(firstAyah.size, 114, "every surah has an ayah 1");

for (const [surah, text] of firstAyah) {
  if (surah === 1) {
    assert.ok(strip(text).startsWith(BASMALA), "surah 1 ayah 1 IS the basmala and must keep it");
    continue;
  }
  const head = strip(text).replace(/\s+/g, " ").trim();
  assert.ok(
    !head.startsWith(BASMALA),
    `surah ${surah} ayah 1 must not begin with the basmala: ${text.slice(0, 40)}`
  );
}

// Surah 9 has no basmala at all, so stripping must not have removed four words from it.
// Compared in bare letters: the stored form writes the madda as a separate mark (ا + U+0653),
// so a literal typed with the precomposed letter would not match even though the text is right.
assert.ok(
  strip(firstAyah.get(9) ?? "").replace(/\s+/g, "").startsWith("براءة"),
  "surah 9 ayah 1 still starts with its own first word, not four words shorter"
);

// And the exporter must carry the rule, or the next regeneration undoes the file.
const exporter = readFileSync("scripts/export-offline-content.mjs", "utf8");
assert.match(exporter, /stripLeadingBasmala/, "the exporter strips the basmala on export");
assert.match(
  exporter,
  /if \(dataset === 'ayahs'\) rows = rows\.map\(stripLeadingBasmala\)/,
  "the strip is applied to the ayahs dataset"
);

console.log("quran offline: no surah except 1 carries a basmala inside ayah 1, and the exporter keeps it that way");
