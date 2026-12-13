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
