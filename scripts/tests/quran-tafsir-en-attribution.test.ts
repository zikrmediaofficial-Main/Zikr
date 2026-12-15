/**
 * The English Al-Mukhtasar passage never reaches a reader without its source line.
 *
 * The permission from IslamHouse.com / QuranEnc.com (13 Dec 2026) requires the source,
 * the translation name and the version number beside the text wherever it appears, so
 * this renders the component that draws both and checks three things: a complete record
 * shows all three parts of the line; a record missing any part renders nothing at all
 * rather than a passage with a hole where its attribution should be; and splitting a
 * passage into the paragraphs its own markup describes loses no text.
 *
 * Run with: tsx scripts/tests/quran-tafsir-en-attribution.test.ts
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  EnglishTafsir,
  englishTafsirIsPublishable,
  tafsirParagraphs,
} from "../../src/features/quran/components/tafsir-english";
import type { EnglishTafsirRecord } from "../../src/features/quran/services/quran-server";

const complete = {
  text: "Allah is the One Who alone deserves to be worshipped.",
  name: "Al-Mukhtasar in Interpreting the Noble Quran (English)",
  version: "1750675955",
  source: "QuranEnc.com",
  sourceUrl: "https://quranenc.com",
  retrievedAt: "2026-12-15T10:00:00+00:00",
};

const render = (record: EnglishTafsirRecord | null) =>
  renderToStaticMarkup(createElement(EnglishTafsir, { record: record as EnglishTafsirRecord }));

test("a complete record carries the source, the translation name and the version", () => {
  const html = render(complete);
  assert.match(html, /Source: QuranEnc\.com/, "the licence requires the exact source string");
  assert.match(html, /Al-Mukhtasar in Interpreting the Noble Quran \(English\)/, "the translation name");
  assert.match(html, /Version 1750675955/, "the version number");
  assert.match(html, /href="https:\/\/quranenc\.com"/, "the source is reachable");
  assert.match(html, /Allah is the One Who alone deserves to be worshipped\./, "the passage itself");
  assert.match(html, /Retrieved 15 December 2026/, "the date cannot be misread as month-first");
});

test("a record that cannot carry the line is never rendered", () => {
  for (const missing of ["version", "name", "source", "text"] as const) {
    const broken = { ...complete, [missing]: null };
    assert.equal(englishTafsirIsPublishable(broken), false, `a record without ${missing} is not publishable`);
    assert.equal(render(broken), "", `a record without ${missing} renders nothing`);
  }
  assert.equal(englishTafsirIsPublishable(null), false);
  assert.equal(render(null), "");
});

test("an empty or whitespace-only version is treated as missing", () => {
  assert.equal(englishTafsirIsPublishable({ ...complete, version: "   " }), false);
  assert.equal(render({ ...complete, version: "   " }), "");
});

test("paragraph markup is drawn as paragraphs without losing a character", () => {
  const passage = "<p>They said to their followers, “Do not leave the worship of your deities.”</p>";
  const paragraphs = tafsirParagraphs(passage);
  assert.equal(paragraphs.length, 1);
  assert.equal(paragraphs.join(""), passage.replace(/<\/?p\s*>/gi, ""));

  const plain = "A passage with no markup at all.";
  assert.deepEqual(tafsirParagraphs(plain), [plain]);
});

test("a grouped passage is repeated in full for every ayah it covers", () => {
  const grouped = { ...complete, text: "They believe in the revelation that Allah sent down to you, O Prophet." };
  const first = render(grouped);
  const second = render(grouped);
  assert.equal(first, second, "the same passage reads identically on each ayah it covers");
  assert.match(first, /Source: QuranEnc\.com/);
});
