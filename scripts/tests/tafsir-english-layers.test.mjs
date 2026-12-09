import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

/**
 * The English tafsir page has three layers in a fixed order of authority, and a
 * juz with no temporary rendering must say so instead of showing something else.
 * This pins the hierarchy so a later edit cannot quietly flatten it into "an
 * English tafsir" or fall back to untranslated Arabic.
 */
const page = readFileSync("src/app/(ar)/tafsir/[juz]/page.tsx", "utf8");
const english = readFileSync("src/features/quran/components/juz-tafsir-english.tsx", "utf8");
const lib = readFileSync("src/lib/content/tafsir-juz.ts", "utf8");

// 1. The Arabic page serves the English renderer only when the request locale is English.
assert.match(page, /getRequestLocale\(\)\)?\s*===\s*'en'/, "the Arabic page must branch on the request locale");
assert.match(page, /<JuzTafsirEnglish/, "the English renderer must be mounted from the same route");

// 2. Layer one: the licensed translation, with its attribution, comes first.
const licensedIndex = english.indexOf("english[key]");
const temporaryIndex = english.indexOf("temporary[key]");
const referenceIndex = english.indexOf("{ARABIC_REFERENCE_LINK}");
assert.ok(licensedIndex > -1, "the licensed translation must be rendered");
assert.ok(temporaryIndex > licensedIndex, "the temporary rendering must follow the licensed translation");
assert.ok(referenceIndex > temporaryIndex, "the link back to the Arabic must come after the temporary rendering");
assert.match(english, /TRANSLATION_ATTRIBUTION/, "the translation attribution must be printed");
assert.match(english, /TEMPORARY_TAFSIR_LABEL/, "the temporary block must carry its label");
assert.match(english, /TEMPORARY_TAFSIR_NOTICE/, "the temporary block must carry its notice");

// 3. The temporary text is labelled as machine translation, never presented as a tafsir.
assert.match(lib, /TEMPORARY_TAFSIR_LABEL\s*=\s*"Temporary machine translation"/);
assert.match(lib, /Arabic tafsir is the reference/, "the notice must name the Arabic as the reference");
assert.match(lib, /ARABIC_REFERENCE_LINK/, "the Arabic page must be reachable from the English page");

// 4. A juz with no temporary entry says so plainly; it never falls back to Arabic text
//    or to the licensed translation standing in for tafsir.
assert.match(
  english,
  /rendered \?\?/,
  "a missing temporary entry must hit an explicit fallback branch",
);
assert.match(
  english,
  /not ready yet\. The Arabic tafsir below is the reference\./,
  "the fallback must say the rendering is not ready and point to the Arabic",
);

// 5. The real data files exist and cover the Quran.
for (const path of [
  "content/tafsir/rowwad-en.json",
  "content/tafsir/tafsir-en-temporary.json",
  "content/tafsir/surah-names-en.json",
]) {
  assert.ok(existsSync(path), `${path} must exist`);
}
const englishAyahs = JSON.parse(readFileSync("content/tafsir/rowwad-en.json", "utf8"));
assert.equal(Object.keys(englishAyahs).length, 6236, "every ayah needs a licensed English translation");
const names = JSON.parse(readFileSync("content/tafsir/surah-names-en.json", "utf8"));
assert.equal(Object.keys(names).length, 114, "every surah needs an English name");
const temporary = JSON.parse(readFileSync("content/tafsir/tafsir-en-temporary.json", "utf8"));
assert.ok(Object.keys(temporary).length > 0, "the temporary bundle must not be empty");

// 6. The English page must not print Arabic-Indic digits: it is an English page.
assert.ok(!/[٠-٩]/.test(english), "the English renderer must use Latin digits only");

console.log(
  `tafsir-english-layers: OK — 3 layers in order, ${Object.keys(englishAyahs).length} licensed translations, ${Object.keys(names).length} English surah names, ${Object.keys(temporary).length} temporary entries, honest fallback pinned`,
);
