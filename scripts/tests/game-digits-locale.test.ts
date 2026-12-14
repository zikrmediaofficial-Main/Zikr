/**
 * The digits a game shows belong to the page, not to the formatter.
 *
 * The defect this guards: formatGameNumber was hardcoded to ar-EG, so an English page rendered
 * Arabic-Indic digits, and Arabic-Indic zero is a raised dot, which reads as a missing value
 * rather than as a wrong numeral. The first fix gave the formatter a required locale, which
 * catches every call site that passes it a number — and silently misses every call site that
 * builds the string itself, because a string never reaches the formatter. That second hole was
 * real: the wudu step counter, the pairs and words counters and the stage counters were all
 * concatenating numbers, and the Arabic page was showing Latin digits in them.
 *
 * So this test asserts on both paths: the formatter's output in each locale, and the absence of
 * the string-building hole in the game components.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { formatGameNumber } from "../../src/features/kids/components/games/game-number";

const ARABIC_INDIC = /[\u0660-\u0669]/;
const LATIN = /[0-9]/;

// --- the formatter, asserted on what it returns -------------------------------------------

for (const value of [0, 1, 5, 12, 30, 999, 12345]) {
  const english = formatGameNumber(value, "en");
  const arabic = formatGameNumber(value, "ar");

  assert.equal(ARABIC_INDIC.test(english), false, `English output for ${value} carried an Arabic-Indic digit: ${english}`);
  assert.equal(LATIN.test(arabic), false, `Arabic output for ${value} carried a Latin digit: ${arabic}`);
  assert.ok(english.length > 0 && arabic.length > 0, `empty output for ${value}`);
}

// The zero case is the one that presented as a missing value rather than as a wrong numeral.
assert.equal(formatGameNumber(0, "en"), "0");
assert.equal(LATIN.test(formatGameNumber(0, "ar")), false);

// --- the hole the signature cannot see: numbers built into a string before the HUD --------

const GAME_FILES = [
  "kids-game-kit.tsx",
  "kids-values-coloring.tsx",
  "kids-action-adventure.tsx",
  "kids-action-runner-road.tsx",
  "kids-learning-games.tsx",
  "kids-letter-lab.tsx",
  // The taxi was rebuilt as a 3D Corniche ride, so the file this list used to name no
  // longer exists. The live game is checked in its place rather than the old one being
  // dropped from the list: a game that changes shape keeps its coverage.
  "taxi/alexandria-taxi-3d.tsx",
];

for (const file of GAME_FILES) {
  const source = readFileSync(`src/features/kids/components/games/${file}`, "utf8");
  // A HUD value that concatenates numbers is a value the formatter never sees.
  const offenders = source
    .split("\n")
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => /value:\s*[^,]*\+\s*"\/"\s*\+/.test(line) && !line.includes("formatGameNumber"));

  assert.deepEqual(
    offenders.map(o => `${file}:${o.number}`),
    [],
    `${file} builds a HUD counter out of numbers without the formatter, so the language of the page never reaches it`
  );
}
