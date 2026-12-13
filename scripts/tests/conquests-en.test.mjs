import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const content = JSON.parse(
  readFileSync(path.join(process.cwd(), "content/i18n/conquests.en.json"), "utf8"),
);
const entries = Object.entries(content.conquests ?? {});

test("all fifteen conquests have their own English description", () => {
  assert.equal(entries.length, 15);
  for (const [id, entry] of entries) {
    assert.ok(entry.expectedNameAr?.trim(), `${id} has no expectedNameAr`);
    assert.ok(entry.descriptionEn?.trim(), `${id} has no English`);
    assert.doesNotMatch(entry.descriptionEn, /Original historical overview/i, `${id} kept the placeholder`);
    assert.doesNotMatch(entry.descriptionEn, /[\u0600-\u06FF]/, `${id} still contains Arabic`);
    const words = entry.descriptionEn.trim().split(/\s+/).length;
    assert.ok(words >= 8 && words <= 45, `${id} is ${words} words`);
  }
});

test("no two conquests share a description, which is the whole point of this table", () => {
  const values = entries.map(([, entry]) => entry.descriptionEn.trim());
  assert.equal(new Set(values).size, values.length, "two conquests share the same English");
});
