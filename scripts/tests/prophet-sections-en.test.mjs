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

test("Moses has English for all six editorial sections, and none for the Quranic one", () => {
  const entries = content.prophets?.musa ?? [];
  assert.equal(entries.length, 6, "expected six editorial sections for Moses");
  const titles = entries.map((entry) => entry.expectedTitleAr);
  assert.equal(new Set(titles).size, titles.length, "two entries claim the same section title");
  assert.ok(!titles.includes(content.quranText.expectedTitleAr), "the Quranic-text section must not get editorial English");
  for (const entry of entries) {
    assert.ok(entry.expectedTitleAr?.trim(), "an entry is missing expectedTitleAr");
    assert.ok(entry.contentEn?.trim(), `no English for ${entry.expectedTitleAr}`);
    assert.doesNotMatch(entry.contentEn, /[\u0600-\u06FF]/, `${entry.expectedTitleAr} still contains Arabic`);
    assert.doesNotMatch(entry.contentEn, /original editorial summary|editorial module/i, `${entry.expectedTitleAr} kept the placeholder`);
    const words = entry.contentEn.trim().split(/\s+/).length;
    assert.ok(words >= 15 && words <= 130, `${entry.expectedTitleAr} is ${words} words`);
  }
});
