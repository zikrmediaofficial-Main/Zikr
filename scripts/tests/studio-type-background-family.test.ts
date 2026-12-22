import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { pickFilmSequence, type BackgroundStore } from "../../src/features/videos/services/background-store";

/**
 * A type's own background family, and the two ways it must not change anything.
 *
 * The types screen lets a type name the family its films are drawn from. The rule is narrow on purpose:
 * it wins only when the family is eligible for the film's topic, and a family that is not eligible - or
 * no family at all - leaves exactly the rotation the worker had before. A setting that quietly changed
 * every film would be a worse outcome than a setting that does nothing, so both fallbacks are asserted.
 */

const store = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../src/features/videos/data/background-store.json", import.meta.url)), "utf8"),
) as BackgroundStore;

const seed = "studio-type-background-family";
const rotation = pickFilmSequence(store, "quran", seed, { platesNeeded: 4 });

// 1. No preference is the old behaviour: the rotation picks, and it picks something.
assert.ok(rotation.family, "the rotation must choose a family for the quran topic");
assert.ok(rotation.sequence, "the rotation must choose a sequence for the quran topic");

// 2. A preference that is eligible wins, and the choice says so.
const preferred = pickFilmSequence(store, "quran", seed, { platesNeeded: 4, preferredFamily: "clay" });
assert.equal(preferred.family, "clay", "an eligible preferred family must be the family used");
assert.ok(preferred.sequence, "an eligible preferred family must carry a sequence");
assert.ok(
  preferred.considered.some((entry) => entry.family === "clay" && entry.reason.startsWith("chosen:")),
  "the choice must record that the type's own family was chosen",
);

// 3. A preference the topic cannot serve falls back to the rotation, and says why.
const ineligible = pickFilmSequence(store, "quran", seed, { platesNeeded: 4, preferredFamily: "no-such-family" });
assert.equal(ineligible.family, rotation.family, "an ineligible preference must leave the rotation in charge");
assert.equal(ineligible.sequence?.id, rotation.sequence?.id, "an ineligible preference must not change the sequence");
assert.ok(
  ineligible.considered.some((entry) => entry.family === "no-such-family" && entry.reason.includes("not eligible")),
  "an ineligible preference must be recorded as the reason it was passed over",
);

// 4. An empty preference is no preference: a stored blank cannot change a film.
const blank = pickFilmSequence(store, "quran", seed, { platesNeeded: 4, preferredFamily: "   " });
assert.equal(blank.family, rotation.family);

console.log("studio-type-background-family: ok");
