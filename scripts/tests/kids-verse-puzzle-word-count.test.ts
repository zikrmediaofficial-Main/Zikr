import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tokenise } from "../../src/features/quran/utils/quran-tokenise.mjs";
import { KIDS_LEVEL_COUNT } from "../../src/lib/games/kids-level-system";
import { getVersePuzzleReference } from "../../src/lib/games/verse-puzzle";

// The kids verse game serves one whitespace-split token per puzzle piece, and a child has to
// place every piece. A token that is only a Quranic mark can never be placed as a word, so an
// ayah that carries one becomes a round that cannot be won. This test pins the game's reference
// list to ayahs where the two counts agree, and says what to do when a new one does not.

const pagesDir = fileURLToPath(
  new URL("../../public/mushaf/pages/", import.meta.url)
);
const textByAyah = new Map<string, string>();
for (const file of readdirSync(pagesDir)) {
  if (!file.endsWith(".json")) continue;
  const page = JSON.parse(readFileSync(join(pagesDir, file), "utf8")) as {
    ayahs?: Array<{ s: number; a: number; t: string }>;
  };
  for (const ayah of page.ayahs ?? []) {
    textByAyah.set(`${ayah.s}:${ayah.a}`, ayah.t);
  }
}

const references = new Set<string>();
for (const difficulty of ["easy", "normal", "hard"] as const) {
  for (let level = 0; level < KIDS_LEVEL_COUNT; level += 1) {
    const reference = getVersePuzzleReference(difficulty, level);
    references.add(`${reference.surah}:${reference.ayah}`);
  }
}

assert.ok(
  references.size > 0,
  "the verse puzzle must reference at least one ayah"
);

const marked: string[] = [];
for (const key of references) {
  const text = textByAyah.get(key);
  assert.ok(text, `the mushaf text has no entry for ${key}`);
  const split = text.split(/\s+/u).filter(Boolean).length;
  const counted = tokenise(text).length;
  if (split !== counted) {
    marked.push(`${key} (${split - counted} mark-only token(s))`);
  }
}

assert.deepEqual(
  marked,
  [],
  "A verse-puzzle ayah carries a standalone Quranic mark, so the game would serve a piece " +
    "that can never be placed and the round could not be won:\n  " +
    marked.join("\n  ") +
    "\nWhat to do: the game must count words with tokenise() from " +
    "src/features/quran/utils/quran-tokenise.mjs instead of splitting on whitespace, or the " +
    "ayah must leave the reference list. Do not drop the mark from the text; it is part of " +
    "what is recited."
);

console.log(
  `kids verse puzzle: ${references.size} referenced ayahs carry no mark-only token`
);
