#!/usr/bin/env node
/**
 * Caption size check.
 *
 * The clay series fixes its caption sizes by measurement, not by taste: a narration line
 * renders 27-28 px of glyph height on a 1920-tall frame, which comes from style size 54 at
 * PlayResY 1920 in Noto Naskh Arabic. This script fails if an episode's caption file has
 * drifted from that, so a render cannot quietly change the reading size of the series.
 *
 * usage: node scripts/check-caption-size.mjs path/to/captions.ass
 */
import { readFileSync } from "node:fs";

const EXPECTED = {
  Narr: { font: "Noto Naskh Arabic", size: 54 },
  Quran: { font: "Noto Naskh Arabic", size: 46 },
  PlayResY: 1920,
};

const file = process.argv[2];
if (!file) {
  console.error("usage: node scripts/check-caption-size.mjs <captions.ass>");
  process.exit(2);
}

const text = readFileSync(file, "utf8");
const failures = [];

const playResY = /^PlayResY:\s*(\d+)/m.exec(text);
if (!playResY || Number(playResY[1]) !== EXPECTED.PlayResY) {
  failures.push(`PlayResY is ${playResY ? playResY[1] : "missing"}, expected ${EXPECTED.PlayResY}`);
}

for (const [style, want] of Object.entries(EXPECTED)) {
  if (style === "PlayResY") continue;
  const line = new RegExp(`^Style:\\s*${style},([^,]+),(\\d+),`, "m").exec(text);
  if (!line) {
    failures.push(`style ${style} is missing`);
    continue;
  }
  const [, font, size] = line;
  if (font.trim() !== want.font) failures.push(`style ${style} font is "${font}", expected "${want.font}"`);
  if (Number(size) !== want.size) failures.push(`style ${style} size is ${size}, expected ${want.size}`);
}

const narration = /^Dialogue:[^\n]*?,Narr,/m.test(text);
const verse = /^Dialogue:[^\n]*?,Quran,/m.test(text);
if (!narration) failures.push("no narration caption found");
if (!verse) failures.push("no verse caption found");

if (failures.length) {
  console.error("caption size check FAILED:");
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}

console.log("caption size check ok: Narr 54, Quran 46, PlayResY 1920, both caption kinds present");
