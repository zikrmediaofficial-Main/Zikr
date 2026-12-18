/**
 * A whole-surah source is approved per file, and only on the self-CC0 dedication.
 *
 * Eight of the first sixty files in the reciter's Commons category are CC BY-SA 4.0, most of the
 * Mujawwad set among them. An entry that approved the reciter by name would sweep ShareAlike into a
 * project that has none, so the register names a file and its SHA-1, and this asserts the form rather
 * than trusting whoever adds the next one to remember.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

type WholeSurahFile = {
  surahId: number;
  file: string;
  fileUrl: string;
  uploader: string;
  licenceForm: string;
  sha1: string;
  byteSize: number;
  durationSeconds: number;
  timings: string;
};

const register = JSON.parse(
  readFileSync("scripts/clay-series/recitation/approved-sources.json", "utf8"),
) as { sources: Array<{ id: string; whole_surah_files?: WholeSurahFile[] }> };

const files = register.sources.flatMap((source) => (source.whole_surah_files ?? []).map((file) => ({ source, file })));

for (const { source, file } of files) {
  assert.equal(
    file.licenceForm,
    "self-cc-zero",
    `${file.file} must be approved on the self-CC0 dedication, not on a reciter's name`,
  );
  assert.match(file.sha1, /^[0-9a-f]{40}$/u, `${file.file}: a whole-surah entry is keyed to a file's own SHA-1`);
  assert.ok(file.byteSize > 1_000_000, `${file.file}: a byte count is part of the identification`);
  assert.ok(file.durationSeconds > 60, `${file.file}: a duration is part of the identification`);
  assert.match(file.fileUrl, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/u, `${file.file}: the entry names the file page it was checked on`);
  assert.ok(file.uploader.trim().length > 0, `${file.file}: the uploader is recorded`);
  assert.ok(file.timings.trim().length > 0, `${file.file}: whether timings exist is recorded, not left blank`);
  assert.equal(source.id, "aqib-azeez-cc0", `${file.file}: a whole-surah file belongs to the source it was measured under`);
}

console.log(`approved-sources-whole-surah: ${files.length} whole-surah file(s) keyed per file and SHA-1 on the self-CC0 dedication`);
