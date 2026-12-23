/**
 * The car has to show what it has taken.
 *
 * On production f526528f the taxi was driven into a wall until the HUD read
 * damage, and the car in the frame was the same clean yellow it started as. The
 * damage existed as a number and nowhere else. This test measures the marks that
 * number now draws, and it fails on the old behaviour, where there were none.
 *
 * What is asserted is the property a player would notice, not the paint:
 *
 *   - a clean car shows nothing;
 *   - the first real knock shows something, so a scrape is not silent;
 *   - every mark that has appeared stays, and gets darker, as damage climbs;
 *   - the worst mark waits for damage that took several hits to reach.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { DAMAGE_MARK_INK, DAMAGE_MARKS, damageMarkState } from "../../src/features/kids/components/games/taxi/raml/raml-damage";
import { TAXI_BLACK, TAXI_ORANGE, TAXI_YELLOW } from "../../src/features/kids/components/games/taxi/taxi-art";

/** WCAG relative luminance, so "can a person see it" is a number and not a taste. */
function luminance(tone: number) {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((tone >> 16) & 255) + 0.7152 * channel((tone >> 8) & 255) + 0.0722 * channel(tone & 255);
}

function contrast(a: number, b: number) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/**
 * The defect this measures: the mark was 0x101012 on a tub of TAXI_BLACK, a
 * contrast ratio of 1.11:1. At damage 16 the car was clean at four times
 * magnification, and no threshold would have fixed a dark mark on a dark panel.
 */
test("the mark reads against both paints the car is made of", () => {
  assert.ok(contrast(0x101012, TAXI_BLACK) < 1.5, "the old ink was invisible on the tub, which is the defect");
  assert.ok(contrast(DAMAGE_MARK_INK.primer, TAXI_BLACK) >= 8, `primer on the tub is ${contrast(DAMAGE_MARK_INK.primer, TAXI_BLACK).toFixed(1)}:1`);
  assert.ok(contrast(DAMAGE_MARK_INK.chip, TAXI_BLACK) >= 12, "the chipped lip is the brightest thing on the panel");
  // Primer alone vanishes on the yellow and the orange, which is why the mark
  // carries a dark core as well: one tone cannot read on both paints.
  assert.ok(contrast(DAMAGE_MARK_INK.core, TAXI_YELLOW) >= 6, `core on the yellow is ${contrast(DAMAGE_MARK_INK.core, TAXI_YELLOW).toFixed(1)}:1`);
  assert.ok(contrast(DAMAGE_MARK_INK.core, TAXI_ORANGE) >= 5.5, "core on the orange reads too");
  assert.ok(contrast(DAMAGE_MARK_INK.base, 0xffffff) === 1, "the material tint stays white, so the texture's tones are what is drawn");
});

const visible = (damage: number) => damageMarkState(damage).filter((mark) => mark.visible);

test("a clean car shows no damage", () => {
  assert.equal(visible(0).length, 0);
  assert.equal(visible(1.9).length, 0);
});

test("the first real knock shows a mark", () => {
  const marks = visible(2);
  assert.ok(marks.length >= 1, "damage 2 must draw something, or a scrape is silent");
  assert.ok(marks.every((mark) => mark.opacity > 0 && mark.opacity <= 1));
});

test("marks only accumulate, and only darken, as damage climbs", () => {
  const levels = [0, 2, 12, 25, 35, 60, 200];
  let previousCount = 0;
  let previousOpacity = 0;
  for (const level of levels) {
    const marks = visible(level);
    assert.ok(marks.length >= previousCount, `damage ${level} lost a mark that was already there`);
    const strongest = Math.max(0, ...marks.map((mark) => mark.opacity));
    assert.ok(strongest >= previousOpacity, `damage ${level} made the marks lighter`);
    previousCount = marks.length;
    previousOpacity = strongest;
  }
});

test("the whole car is marked only after real damage", () => {
  assert.ok(visible(24).length < DAMAGE_MARKS.length, "the full set must not appear at the first scrape");
  assert.equal(visible(35).length, DAMAGE_MARKS.length);
});

test("a mark's opacity stays inside what a material can take", () => {
  for (const mark of damageMarkState(1000)) {
    assert.ok(mark.opacity >= 0 && mark.opacity <= 1, `${mark.id} opacity ${mark.opacity} is out of range`);
  }
});

test("nonsense damage draws nothing rather than throwing", () => {
  for (const value of [-5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const marks = damageMarkState(value);
    assert.ok(marks.every((mark) => mark.visible === false), `damage ${String(value)} drew a mark`);
  }
});
