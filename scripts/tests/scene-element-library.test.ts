import assert from "node:assert/strict";
import {
  ELEMENT_FAMILIES,
  ELEMENT_PALETTES,
  buildElementSet,
  elementCountsByFamily,
  elementPalette,
  mixHex,
} from "../../src/features/videos/services/scene-element-library";
import { SCENE_MOODS } from "../../src/features/videos/services/scene-library-record";

const elements = buildElementSet();

// Every element is addressable and unique, or a library row cannot name it.
assert.equal(new Set(elements.map((element) => element.id)).size, elements.length, "element ids must be unique");

// A variant that renders identically to its sibling is not a variant, it is a duplicate row.
const byFamilyPalette = new Map<string, Set<string>>();
for (const element of elements) {
  const key = `${element.family}/${element.palette}/${element.sizeFamily}`;
  const seen = byFamilyPalette.get(key) ?? new Set<string>();
  assert.ok(!seen.has(element.svg), `${element.id} renders the same markup as a sibling variant`);
  seen.add(element.svg);
  byFamilyPalette.set(key, seen);
}

// No element carries text: text is composed at render time by the renderer that knows the
// Arabic typography and the safe area. An element with its own words is a second typesetter.
for (const element of elements) {
  assert.ok(!/<text|<tspan/.test(element.svg), `${element.id} carries text of its own`);
  assert.equal(element.hasBurnedText, false);
}

// Transparent: no element may paint its own full-frame background, or it would cover the plate.
for (const element of elements) {
  assert.ok(
    !new RegExp(`<rect x="0" y="0" width="${element.width}" height="${element.height}"`).test(element.svg),
    `${element.id} paints a full-frame background`,
  );
}

// Moods and palettes come from the closed vocabularies, so the picker can filter on them.
for (const element of elements) {
  assert.ok((SCENE_MOODS as readonly string[]).includes(element.mood), `${element.id} has an open mood`);
  assert.ok(ELEMENT_PALETTES.includes(element.palette));
  assert.equal(element.origin, "system:element");
}

// Every family the studio can ask for actually has elements in it.
const counts = elementCountsByFamily(elements);
for (const family of ELEMENT_FAMILIES) {
  assert.ok((counts[family] ?? 0) > 0, `${family} is declared but empty`);
}

// Palettes are read from the composition presets, not typed again.
assert.equal(elementPalette("quran").panelHex, "06130F");
assert.equal(mixHex("000000", "FFFFFF", 0), "000000");
assert.equal(mixHex("000000", "FFFFFF", 1), "FFFFFF");

console.log(`scene-element-library: ${elements.length} elements across ${ELEMENT_FAMILIES.length} families, none with text, all transparent`);
