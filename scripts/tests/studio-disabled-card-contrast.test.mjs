import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { contrastRatio } from "../contrast-pixels.mjs";

/**
 * The disabled quran card on the studio's type chooser is the one place a person learns why they
 * cannot make that film. It used to say so at 3.14:1 (the 10px badge) and 4.34:1 (the 11px note),
 * measured from pixels on 2026-12-17 - because the card faded its whole subtree to 0.72 and the inks
 * inside it were already translucent, so two reductions multiplied. A disabled control should read as
 * disabled by its affordance, not by being unreadable.
 *
 * This test holds the two halves: the card does not fade its text, and the inks it uses clear 4.5:1
 * against the surfaces they actually sit on, computed from the token values in the component.
 */

const source = readFileSync(
  fileURLToPath(new URL("../../src/features/admin/video-studio/components/admin-video-studio-client.tsx", import.meta.url)),
  "utf8",
);

// ---- the card does not fade itself -------------------------------------------------------------
assert.ok(
  !/opacity:\s*blocked\s*\?/.test(source),
  "the disabled card must not fade its whole subtree: that put a second reduction on top of translucent inks",
);
// Scoped to the card's own style block. Asserting the pattern anywhere in the file passed while the
// badge alone carried it - the card could have lost its sunk body and this test would still have gone
// green. The card's className is unique to it, so the slice starts there.
const cardStart = source.indexOf('className="flex flex-col rounded-xl border p-3 text-right transition disabled:cursor-not-allowed"');
assert.ok(cardStart > 0, "the type card's style block must be findable");
const cardStyleEnd = source.indexOf("}}", cardStart);
assert.ok(cardStyleEnd > cardStart, "the type card's style block must close");
const cardStyle = source.slice(cardStart, cardStyleEnd);
assert.match(
  cardStyle,
  /background:\s*blocked\s*\?\s*"var\(--s-panel-sunk\)"/,
  "the card itself must recede when disabled: a sunk body, decided against a dashed border (reads as an empty slot) and a stronger solid border (reads as emphasis)",
);

// ---- the badge says why, in the solid ink ------------------------------------------------------
const badge = source.slice(source.indexOf("غير متاح الآن") - 700, source.indexOf("غير متاح الآن") + 200);
assert.match(badge, /color:\s*blocked\s*\?\s*"var\(--s-ink\)"/, "the blocked badge takes the solid ink, not the faint one");
assert.match(badge, /background:\s*blocked\s*\?\s*"var\(--s-panel-sunk\)"/, "the blocked badge sits on a sunk chip, so it reads as a state rather than as decoration");

// ---- the numbers, from the tokens themselves ---------------------------------------------------
const token = (block, name) => {
  const match = new RegExp(`"--${name}":\\s*"(#|rgba?\\()[^"]+"`).exec(block);
  assert.ok(match, `token --${name} must exist`);
  return match[0].split(":")[1].trim().replace(/^"|",?$/g, "");
};
const parse = (value) => {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /rgba?\(([^)]+)\)/.exec(value);
  assert.ok(rgba, `cannot parse colour ${value}`);
  const parts = rgba[1].split(",").map((part) => Number(part.trim()));
  return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
};
const over = (fg, bg) => fg.slice(0, 3).map((channel, index) => Math.round(channel * fg[3] + bg[index] * (1 - fg[3])));

const darkBlock = source.slice(source.indexOf("dark: {"), source.indexOf("light: {"));
const lightBlock = source.slice(source.indexOf("light: {"), source.indexOf("};", source.indexOf("light: {")));

for (const [name, block, groundName] of [["dark", darkBlock, "--s-ground"], ["light", lightBlock, "--s-ground"]]) {
  const ground = parse(token(block, groundName.slice(2)));
  const panel = parse(token(block, "s-panel"));
  const accentSoft = parse(token(block, "s-accent-soft"));
  // The card's own background is the accent wash over the panel over the ground, which is what a
  // reader's eye resolves; the badge sits on a sunk chip over that.
  const panelPainted = over(panel, ground.slice(0, 3));
  const card = over(accentSoft, panelPainted);
  const chip = over(parse(token(block, "s-panel-sunk")), card);

  const ink = parse(token(block, "s-ink"));
  const soft = parse(token(block, "s-ink-soft"));

  const inkOnCard = contrastRatio(over(ink, card), card);
  const softOnCard = contrastRatio(over(soft, card), card);
  const inkOnChip = contrastRatio(over(ink, chip), chip);

  assert.ok(inkOnCard >= 4.5, `${name}: the title ink reads ${inkOnCard.toFixed(2)}:1 on the card, under the floor`);
  assert.ok(softOnCard >= 4.5, `${name}: the note ink reads ${softOnCard.toFixed(2)}:1 on the card, under the floor`);
  assert.ok(inkOnChip >= 4.5, `${name}: the badge ink reads ${inkOnChip.toFixed(2)}:1 on its chip, under the floor`);
  console.log(`${name}: title ${inkOnCard.toFixed(2)}:1, note ${softOnCard.toFixed(2)}:1, badge ${inkOnChip.toFixed(2)}:1`);
}

console.log("studio-disabled-card-contrast: ok");
