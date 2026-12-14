import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";

// Bundled audio ships inside the app, so three things have to hold and keep
// holding: every file the code points at is really in the repository, every
// entry carries the licence it is redistributed under, and the wiring that
// plays it is still there.

const library = readFileSync("src/lib/audio/bundled-library.ts", "utf8");

function entriesFor(blockName) {
  const start = library.indexOf(`export const ${blockName}`);
  assert.ok(start >= 0, `${blockName} must exist in the bundled audio library`);
  const nextExport = library.indexOf("export const", start + 10);
  return library.slice(start, nextExport === -1 ? undefined : nextExport);
}

for (const block of ["FAJR_ADHAN", "EID_TAKBEERAT"]) {
  const source = entriesFor(block);
  for (const field of ["webUrl", "sourceUrl", "sourceName", "license", "licenseUrl", "attribution"]) {
    assert.match(
      source,
      new RegExp(`${field}:\\s*"[^"]+"`),
      `${block} must record ${field}: a file in the repo proves nothing about the right to redistribute it`,
    );
  }
  const file = /webUrl:\s*"(\/audio\/[^"]+)"/.exec(source)?.[1];
  assert.ok(file, `${block} must point at a local /audio file`);
  assert.ok(existsSync(`public${file}`), `public${file} must be committed`);
  assert.ok(statSync(`public${file}`).size > 10_000, `public${file} must not be an empty placeholder`);
}

const recitation = entriesFor("BUNDLED_RECITATION");
for (const field of ["sourceUrl", "sourceName", "license", "licenseUrl", "attribution"]) {
  assert.match(recitation, new RegExp(`${field}:\\s*"[^"]+"`), `the bundled recitation must record ${field}`);
}
assert.match(recitation, /license:\s*"CC0 1\.0"/, "the bundled recitation is the CC0 Aaqib Azeez set");

const surahFiles = [...recitation.matchAll(/file:\s*"(\/audio\/quran\/\d{3}\.mp3)"/g)].map(match => match[1]);
assert.ok(surahFiles.length >= 10, "the offline starter set must cover at least ten surahs");
for (const file of surahFiles) {
  assert.ok(existsSync(`public${file}`), `public${file} must be committed`);
}

// Wiring: the Fajr recording has to be reachable as a choice and used for Fajr.
const config = readFileSync("src/lib/audio/config.ts", "utf8");
assert.match(config, /import \{ FAJR_ADHAN \} from "@\/lib\/audio\/bundled-library"/, "the adhan catalogue must import the bundled Fajr recording");
assert.match(config, /key: "site:" \+ FAJR_ADHAN\.key/, "the bundled Fajr recording must use the site choice key prefix so the library can select it");

const prayerAlert = readFileSync("src/features/prayer/hooks/use-prayer-alert.ts", "utf8");
assert.match(prayerAlert, /playFajrAdhanClip/, "the prayer alert must play the Fajr recording");
assert.match(
  prayerAlert,
  /settings\.audioUnlocked && isAudioUnlocked\(\)/,
  "adhan sound must stay behind the user's own audio toggle",
);
assert.match(
  prayerAlert,
  /prayer === "Fajr"\) playFajrAdhanClip\(\)/,
  "only Fajr may use the Fajr recording",
);

const tones = readFileSync("src/lib/audio/spiritual-tones.ts", "utf8");
assert.match(tones, /export function playFajrAdhanClip/, "the Fajr player must exist");
assert.match(tones, /FAJR_ADHAN\.webUrl/, "the Fajr player must play the bundled file, not the selected adhan");

// The mushaf has to be able to play the bundled recitation with no network.
const reader = readFileSync("src/features/quran/components/mushaf-reader.tsx", "utf8");
assert.match(reader, /bundledRecitationUrl\(surahForAudio\)/, "the mushaf player must resolve bundled surahs locally");
assert.match(reader, /BUNDLED_RECITATION\.code/, "the bundled reciter must be selectable in the mushaf");

// The Eid takbeerat must be reachable from the audio page.
const audioPage = readFileSync("src/app/(ar)/audio/page.tsx", "utf8");
assert.match(audioPage, /<TakbeeratPlayer \/>/, "the audio page must render the Eid takbeerat player");

// "الصلاة خير من النوم" is Fajr wording and must not be announced for the other prayers.
const worker = readFileSync("public/sw.js", "utf8");
assert.match(worker, /prayerName === "الفجر"/, "the service worker must keep the tathwib wording to Fajr");
