import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const content = JSON.parse(
  readFileSync(path.join(process.cwd(), "content/i18n/prophet-sections.en.json"), "utf8"),
);
const quranText = content.quranText ?? {};

test("the Quranic-text framing exists and says what the section actually holds", () => {
  assert.ok(quranText.titleEn?.trim(), "titleEn is missing");
  assert.ok(quranText.contentEn?.trim(), "contentEn is missing");
  assert.match(quranText.contentEn, /Quranic passages/i);
  assert.match(quranText.contentEn, /Arabic is the revealed text/i);
});

test("the framing never calls the Quran a summary or an editorial module", () => {
  const text = `${quranText.titleEn} ${quranText.contentEn}`;
  assert.doesNotMatch(text, /summary/i);
  assert.doesNotMatch(text, /editorial module/i);
});

test("the framing is English, and keeps the Arabic title it must match as a guard", () => {
  assert.doesNotMatch(quranText.contentEn, /[\u0600-\u06FF]/);
  assert.doesNotMatch(quranText.titleEn, /[\u0600-\u06FF]/);
  assert.match(quranText.expectedTitleAr ?? "", /[\u0600-\u06FF]/, "expectedTitleAr must be the Arabic title the script checks");
});

const shared = content.shared ?? [];
const perProphet = (slug) => [...shared, ...(content.prophets?.[slug] ?? [])];

for (const slug of ["musa", "nuh", "yusuf", "lut", "isa", "adam", "hud", "ibrahim", "yaqub", "yahya", "shuayb", "dawud", "sulayman", "zakariya", "yunus", "ishaq", "ismail", "harun", "salih", "ayyub", "muhammad", "idris", "ilyas", "alyasa", "dhulkifl"]) {
  test(`${slug} has English for all six editorial sections, and none for the Quranic one`, () => {
    const entries = perProphet(slug);
    assert.equal(entries.length, 6, `expected six editorial sections for ${slug}`);
    const titles = entries.map((entry) => entry.expectedTitleAr);
    assert.equal(new Set(titles).size, titles.length, `${slug} has two entries claiming one section title`);
    assert.ok(!titles.includes(content.quranText.expectedTitleAr), "the Quranic-text section must not get editorial English");
    for (const entry of entries) {
      assert.ok(entry.expectedTitleAr?.trim(), "an entry is missing expectedTitleAr");
      assert.ok(entry.contentEn?.trim(), `no English for ${entry.expectedTitleAr}`);
      assert.doesNotMatch(entry.contentEn, /[\u0600-\u06FF]/, `${slug}: ${entry.expectedTitleAr} still contains Arabic`);
      assert.doesNotMatch(entry.contentEn, /original editorial summary|editorial module/i, `${slug}: ${entry.expectedTitleAr} kept the placeholder`);
      const words = entry.contentEn.trim().split(/\s+/).length;
      assert.ok(words >= 15 && words <= 130, `${slug}: ${entry.expectedTitleAr} is ${words} words`);
    }
  });
}

test("the reading-method section is written once, because its Arabic is the same on every prophet", () => {
  assert.equal(shared.length, 1, "expected exactly one shared entry");
  assert.equal(shared[0].expectedTitleAr, "منهج القراءة والتحقق من الروايات");
  for (const slug of ["musa", "nuh", "yusuf", "lut", "isa", "adam", "hud", "ibrahim", "yaqub", "yahya", "shuayb", "dawud", "sulayman", "zakariya", "yunus", "ishaq", "ismail", "harun", "salih", "ayyub", "muhammad", "idris", "ilyas", "alyasa", "dhulkifl"]) {
    assert.ok(
      !(content.prophets?.[slug] ?? []).some((entry) => entry.expectedTitleAr === shared[0].expectedTitleAr),
      `${slug} repeats the shared reading-method section`,
    );
  }
});

test("the shared reading-method section is not labelled as lessons and reflections", () => {
  const entry = shared[0];
  assert.equal(entry.titleEn, "How to read and verify the reports");
  assert.doesNotMatch(entry.titleEn, /lessons and reflections/i);
});
