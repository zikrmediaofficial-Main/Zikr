import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const content = JSON.parse(
  readFileSync(path.join(process.cwd(), "content/i18n/companion-stories.en.json"), "utf8"),
);
const entries = Object.entries(content.stories ?? {});

test("all ten stories that carried the placeholder module line now have English", () => {
  assert.equal(entries.length, 10);
  for (const [id, entry] of entries) {
    assert.ok(entry.expectedTitleAr?.trim(), `${id} has no expectedTitleAr`);
    assert.ok(entry.contentEn?.trim(), `${id} has no English`);
    assert.doesNotMatch(entry.contentEn, /Original educational companion biography module/i, `${id} kept the placeholder`);
    assert.doesNotMatch(entry.contentEn, /[\u0600-\u06FF]/, `${id} still contains Arabic`);
    const words = entry.contentEn.trim().split(/\s+/).length;
    assert.ok(words >= 25 && words <= 200, `${id} is ${words} words`);
  }
});

test("no two stories share a body, and every entry names its row", () => {
  const values = entries.map(([, entry]) => entry.contentEn.trim());
  assert.equal(new Set(values).size, values.length, "two stories share the same English");
  for (const [id, entry] of entries) assert.match(id, /^[0-9a-f-]{36}$/, "keys must be row ids");
});
