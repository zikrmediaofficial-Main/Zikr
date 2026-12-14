/**
 * The tawasheeh card, rendered.
 *
 * "I looked at it" is not a check someone else can repeat, so this renders the list
 * the section actually draws: as many rows as the catalogue holds, and a stated empty
 * state when the catalogue is empty rather than a card with nothing in it.
 *
 * Run with: tsx scripts/tests/ramadan-tawasheeh.test.ts
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { tawasheeh } from "../../src/features/audio/data/tawasheeh-fallback";
import {
  TAWASHEEH_EMPTY_AR,
  TAWASHEEH_EMPTY_EN,
  TawasheehList,
  selectTawasheeh,
} from "../../src/features/ramadan/components/ramadan-tawasheeh";

const render = (items: Parameters<typeof TawasheehList>[0]["items"], isEnglish = false) =>
  renderToStaticMarkup(
    createElement(TawasheehList, {
      items,
      isEnglish,
      currentId: null,
      playing: false,
      onPlay: () => {},
    }),
  );

const rows = (markup: string) => (markup.match(/<li/g) ?? []).length;

test("the card shows one row per entry it selected from the catalogue", () => {
  const selected = selectTawasheeh(tawasheeh);
  assert.ok(selected.length > 0, "the catalogue has nothing featured and nothing else to fall back on");
  assert.ok(selected.length <= 6, "the card is showing more rows than it should");
  assert.equal(rows(render(selected)), selected.length, "the rendered rows do not match the selection");
});

test("an empty catalogue renders the empty state, not an empty card", () => {
  const arabic = render([]);
  assert.equal(rows(arabic), 0, "an empty catalogue rendered rows");
  assert.ok(arabic.includes(TAWASHEEH_EMPTY_AR), "the Arabic empty state is missing");

  const english = render([], true);
  assert.ok(english.includes(TAWASHEEH_EMPTY_EN), "the English empty state is missing");
});

test("a catalogue with nothing featured still fills the card from what it has", () => {
  const unfeatured = tawasheeh.map((item) => ({ ...item, featured: false }));
  const selected = selectTawasheeh(unfeatured);
  assert.equal(selected.length, Math.min(6, unfeatured.length));
  assert.equal(rows(render(selected)), selected.length);
});
