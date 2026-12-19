/**
 * A whole-surah source is approved per file, and on the licence that source actually carries.
 *
 * Eight of the first sixty files in Aaqib Azeez's Commons category are CC BY-SA 4.0, most of the
 * Mujawwad set among them. An entry that approved the reciter by name would sweep ShareAlike into a
 * project that has none, so the register names a file and its SHA-1, and this asserts the form rather
 * than trusting whoever adds the next one to remember.
 *
 * The rule is per source, because the sources are licensed differently. A Commons file must be on the
 * self-CC0 dedication and name its file page. A Quran Foundation file must be on the Foundation's own
 * terms and be served from a host the entry lists - a QF file served from somewhere else is exactly the
 * substitution the host list exists to catch. A source with no rule here fails closed, so adding a third
 * source means writing down what licenses it instead of inheriting an assumption.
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
  timings?: string;
};

type Source = {
  id: string;
  audio_hosts?: { hosts?: string[] };
  whole_surah_files?: WholeSurahFile[];
};

const register = JSON.parse(
  readFileSync("scripts/clay-series/recitation/approved-sources.json", "utf8"),
) as { sources: Source[] };

/** What each source's whole-surah files must prove, by source id. An id not listed fails closed. */
const LICENCE_RULES: Record<string, { licence: RegExp; fileUrl: (file: WholeSurahFile, source: Source) => boolean; fileUrlNote: string }> = {
  "aqib-azeez-cc0": {
    licence: /^self-cc-zero$/u,
    fileUrl: (file) => /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/u.test(file.fileUrl),
    fileUrlNote: "the entry names the Commons file page it was checked on",
  },
  "quran-foundation-abdulbaset-murattal": {
    licence: /^Quran Foundation Developer Terms of Service/u,
    fileUrl: (file, source) => {
      const hosts = source.audio_hosts?.hosts ?? [];
      try {
        return hosts.includes(new URL(file.fileUrl).hostname);
      } catch {
        return false;
      }
    },
    fileUrlNote: "the file is served from a host the entry lists",
  },
};

const files = register.sources.flatMap((source) => (source.whole_surah_files ?? []).map((file) => ({ source, file })));

for (const { source, file } of files) {
  const rule = LICENCE_RULES[source.id];
  assert.ok(rule, `${file.file}: source ${source.id} has no licence rule, so its files cannot be approved by default`);
  assert.match(file.licenceForm, rule.licence, `${file.file} (source ${source.id}) is recorded on the wrong basis: found "${String(file.licenceForm).slice(0, 80)}", which is not the licence that source carries`);
  assert.match(file.sha1, /^[0-9a-f]{40}$/u, `${file.file}: a whole-surah entry is keyed to a file's own SHA-1`);
  assert.ok(Number(file.byteSize) > 1_000_000, `${file.file}: a byte count is part of the identification`);
  assert.ok(Number(file.durationSeconds) > 60, `${file.file}: a duration is part of the identification`);
  assert.ok(rule.fileUrl(file, source), `${file.file}: ${rule.fileUrlNote}`);
  assert.ok(String(file.uploader).trim().length > 0, `${file.file}: the uploader is recorded`);
}

console.log(`approved-sources-whole-surah: ${files.length} whole-surah file(s), each keyed per file and SHA-1 on the licence its source carries`);
