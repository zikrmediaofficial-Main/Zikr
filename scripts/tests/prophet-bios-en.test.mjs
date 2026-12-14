import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();
const content = JSON.parse(
  readFileSync(path.join(ROOT, "content/i18n/prophets.bio.en.json"), "utf8"),
);
const bundled = JSON.parse(
  readFileSync(path.join(ROOT, "public/offline-content/v1/prophets.json"), "utf8"),
);

const FILLER = "A prophet mentioned in the Quran and Islamic tradition.";
const bios = content.bios ?? {};
const entries = Object.entries(bios);

test("every bundled prophet has an English biography in the content file", () => {
  const missing = bundled.filter((row) => !bios[row.slug]).map((row) => row.slug);
  assert.deepEqual(missing, [], `prophets with no English biography: ${missing.join(", ")}`);
  const extra = Object.keys(bios).filter((slug) => !bundled.some((row) => row.slug === slug));
  assert.deepEqual(extra, [], `biographies with no prophet row: ${extra.join(", ")}`);
});

test("no biography repeats the filler sentence the pages used to show", () => {
  const filler = entries.filter(([, bio]) => bio.trim() === FILLER);
  assert.deepEqual(filler.map(([slug]) => slug), []);
});

test("biographies are distinct and substantial enough to read as a paragraph", () => {
  const values = entries.map(([, bio]) => bio.trim());
  assert.equal(new Set(values).size, values.length, "two prophets share the same biography");
  for (const [slug, bio] of entries) {
    const words = bio.trim().split(/\s+/).length;
    assert.ok(words >= 20, `${slug} is ${words} words, too short to match the Arabic paragraph`);
    assert.ok(words <= 80, `${slug} is ${words} words, longer than the Arabic it stands for`);
  }
});

test("biographies are English only, with no Arabic left in them", () => {
  const arabic = entries.filter(([, bio]) => /[\u0600-\u06FF]/.test(bio)).map(([slug]) => slug);
  assert.deepEqual(arabic, [], `biographies containing Arabic characters: ${arabic.join(", ")}`);
});
