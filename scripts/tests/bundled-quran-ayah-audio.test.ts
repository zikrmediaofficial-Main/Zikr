/**
 * The per-ayah path: a verse film whose audio is the verse's own file.
 *
 * Two things are asserted, and the second is the one that matters: a shipped per-ayah file resolves
 * to a real file with a window that is the whole file, and the chapter path is still asked FIRST so a
 * chapter film that worked yesterday makes the same film today.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  BUNDLED_QURAN_AYAH_AUDIO,
  BUNDLED_QURAN_AYAH_URL_SCHEME,
  bundledQuranAyahAudioUrl,
  bundledQuranAyahDurationSeconds,
  bundledQuranAyahLocalPath,
  parseBundledQuranAyahUrl,
} from "../../src/features/videos/services/bundled-quran-ayah-audio";

// Every declared entry ships a real, non-empty file: a row pointing at a path that is not in the
// checkout is a render that fails at the last moment, which is the failure mode this path removes.
for (const entry of BUNDLED_QURAN_AYAH_AUDIO) {
  const local = bundledQuranAyahLocalPath(entry.surahId, entry.ayahNumber);
  assert.ok(local, `no local path for ${entry.surahId}:${entry.ayahNumber}`);
  const absolute = join(process.cwd(), local);
  assert.ok(existsSync(absolute), `${local} is declared but not in the checkout`);
  assert.ok(statSync(absolute).size > 10_000, `${local} is too small to be a recitation file`);
  assert.ok(entry.durationSeconds > 1, `${entry.surahId}:${entry.ayahNumber} has no measured duration`);
}

// The URL is our own scheme, and it is not the chapter scheme: a per-ayah file must never be parsed
// as a chapter, because the chapter resolver would look for a chapter file that does not exist.
const url = bundledQuranAyahAudioUrl(21, 83);
assert.equal(url, `${BUNDLED_QURAN_AYAH_URL_SCHEME}://ayah/021083`);
assert.deepEqual(parseBundledQuranAyahUrl(url), { surahId: 21, ayahNumber: 83 });
assert.equal(parseBundledQuranAyahUrl("bundled-quran://surah/109"), null);
assert.equal(parseBundledQuranAyahUrl("bundled-quran-ayah://ayah/021999"), null, "an ayah that is not bundled must not parse");
assert.equal(bundledQuranAyahAudioUrl(2, 255), null, "only declared ayahs resolve");

// The window is the file: start at zero, end at the file's own measured length.
const duration = bundledQuranAyahDurationSeconds(21, 83);
assert.ok(duration && duration > 1, "21:83 has a measured duration");
assert.ok(duration! * 1000 > 16_000 && duration! * 1000 < 17_000, `21:83 duration is ${duration}s, expected about 16.6`);

// The chapter path is still asked first, and this is a source assertion on purpose: the ordering is
// the guarantee that adding this path cannot change what an existing chapter film renders.
const sources = readFileSync("src/features/videos/services/video-sources.ts", "utf8");
const chapterFirst = sources.indexOf("(await quranSource(span.surahId, span.fromAyah)) ?? quranAyahFileSource(");
assert.ok(chapterFirst > 0, "resolveVideoSource must try the chapter source first and fall back to the per-ayah file");

console.log("bundled-quran-ayah-audio: ok — per-ayah files resolve, and the chapter path is still first");
