import assert from "node:assert/strict";
import {
  alternateLocalePath,
  getPathLocale,
  isEnglishPath,
  localizePath,
  resolvePathLocale,
  stripLocalePrefix,
} from "../../src/lib/i18n/paths";

// English paths are recognized only at the segment boundary.
assert.equal(isEnglishPath("/en"), true);
assert.equal(isEnglishPath("/en/"), true);
assert.equal(isEnglishPath("/en/quran"), true);
assert.equal(isEnglishPath("/en/quran/2/255"), true);
assert.equal(isEnglishPath("/english-lessons"), false);
assert.equal(isEnglishPath("/quran"), false);
assert.equal(isEnglishPath(""), false);
assert.equal(isEnglishPath(null), false);

// Arabic paths are never treated as English, so their URLs do not change.
assert.equal(getPathLocale("/quran"), null);
assert.equal(getPathLocale("/en/quran"), "en");
assert.equal(resolvePathLocale("/quran"), "ar");
assert.equal(resolvePathLocale("/en/quran"), "en");

// Prefix stripping round-trips every content shape.
assert.equal(stripLocalePrefix("/en"), "/");
assert.equal(stripLocalePrefix("/en/quran"), "/quran");
assert.equal(stripLocalePrefix("/quran"), "/quran");
assert.equal(stripLocalePrefix("/en/articles/some-slug"), "/articles/some-slug");
assert.equal(stripLocalePrefix("/en/quran/2/255"), "/quran/2/255");

// Building a localized path is idempotent in both directions.
assert.equal(localizePath("/quran", "en"), "/en/quran");
assert.equal(localizePath("/en/quran", "en"), "/en/quran");
assert.equal(localizePath("/en/quran", "ar"), "/quran");
assert.equal(localizePath("/quran", "ar"), "/quran");
assert.equal(localizePath("/", "en"), "/en");
assert.equal(localizePath("/en", "ar"), "/");
assert.equal(localizePath("/en/", "ar"), "/");

// The toggle always moves to the other tree, keeping the page.
assert.equal(alternateLocalePath("/quran"), "/en/quran");
assert.equal(alternateLocalePath("/en/quran"), "/quran");
assert.equal(alternateLocalePath("/"), "/en");
assert.equal(alternateLocalePath("/en"), "/");
assert.equal(alternateLocalePath("/hadith/bukhari/1"), "/en/hadith/bukhari/1");
assert.equal(alternateLocalePath("/en/hadith/bukhari/1"), "/hadith/bukhari/1");

// Query strings and hashes never leak into the path used for canonical links.
assert.equal(stripLocalePrefix("/en/quran?page=2"), "/quran");
assert.equal(alternateLocalePath("/quran#top"), "/en/quran");
assert.equal(localizePath("/en/search?q=نور", "ar"), "/search");

// Trailing slashes are normalized so canonical output is stable.
assert.equal(localizePath("/quran/", "en"), "/en/quran");
assert.equal(localizePath("/en/quran/", "ar"), "/quran");

console.log("en-locale-paths: ok");
