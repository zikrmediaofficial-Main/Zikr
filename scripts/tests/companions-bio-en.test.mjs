import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const content = JSON.parse(
  readFileSync(path.join(process.cwd(), "content/i18n/companions.bio.en.json"), "utf8"),
);
const entries = Object.entries(content.bios ?? {});

test("every companion with the placeholder biography has real English", () => {
  assert.equal(entries.length, 6, "expected the six rows that carried the placeholder");
  for (const [slug, entry] of entries) {
    assert.ok(entry.expectedNameAr?.trim(), `${slug} has no expectedNameAr`);
    assert.ok(entry.bioEn?.trim(), `${slug} has no English`);
    assert.doesNotMatch(entry.bioEn, /Original concise biography/i, `${slug} kept the placeholder`);
    assert.doesNotMatch(entry.bioEn, /[\u0600-\u06FF]/, `${slug} still contains Arabic`);
    // The Arabic runs about 110 words per biography; English runs longer for the same
    // content, so the bound is wide and exists to catch a stub or a runaway, not to
    // police length.
    const words = entry.bioEn.trim().split(/\s+/).length;
    assert.ok(words >= 70 && words <= 220, `${slug} is ${words} words`);
  }
});

test("no two companions share a biography, and none is the filler sentence", () => {
  const values = entries.map(([, entry]) => entry.bioEn.trim());
  assert.equal(new Set(values).size, values.length, "two companions share the same English");
});
