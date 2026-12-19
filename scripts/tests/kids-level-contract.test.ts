import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { GAME_REGISTRY } from "../../src/lib/games/registry";
import { getGameLevelCount, levelCountFor } from "../../src/lib/games/level-counts";
import { getKidsLevelMeta } from "../../src/lib/games/kids-level-system";

/**
 * A level is a thing the content can produce, and the number a child sees has to be that
 * number.
 *
 * The catalogue used to borrow one constant - KIDS_LEVEL_COUNT, thirty - for every game, so
 * ten games claimed thirty levels while their content held five, twelve or sixteen. Nobody
 * questioned it because the number was plausible: it was the same plausible number on every
 * card.
 *
 * So this test asserts three separate things, because they failed separately:
 *
 *   1. A game may run only the levels its content authored. No authored count means one
 *      course, not thirty borrowed ones.
 *   2. No source file under src/lib/games sets a level count from the shared constant. That
 *      is the shape of the defect, and a source assertion catches it where a number check
 *      cannot: the borrowed count is right by construction until you ask the content.
 *   3. A level's subtitle is written or absent. It used to be assembled by concatenating a
 *      letter chosen by the level number, which produced a sentence that means nothing,
 *      shown to a child as instruction.
 */

const GAMES_DIR = "src/lib/games";

// 1. The claim equals the content.
for (const id of Object.keys(GAME_REGISTRY)) {
  const authored = getGameLevelCount(id);
  assert.equal(
    levelCountFor(id),
    authored ?? 1,
    `${id} must run its authored level count, or one course when it has none`
  );
}

// 2. No game sets its level count from the shared constant.
const ruleFiles = readdirSync(GAMES_DIR).filter(name => name.endsWith(".ts"));
for (const name of ruleFiles) {
  const source = readFileSync(join(GAMES_DIR, name), "utf8");
  // The constant's own module and the catalogue that names the real counts are allowed to
  // mention it; a rule file that assigns it to a game is the defect.
  if (name === "kids-level-system.ts" || name === "level-counts.ts") continue;
  assert.equal(
    /levelCount\s*:\s*KIDS_LEVEL_COUNT/.test(source),
    false,
    `${name} still takes its level count from the shared constant`
  );
}

// 3. Subtitles are authored or absent, never assembled.
for (const id of Object.keys(GAME_REGISTRY)) {
  for (const difficulty of ["easy", "normal", "hard"] as const) {
    for (const index of [0, 1, 6, 12, 29]) {
      const meta = getKidsLevelMeta(id, difficulty, index);
      assert.equal(
        /بنمط|pattern [a-z];/i.test(meta.subtitleAr + " " + meta.subtitleEn),
        false,
        `${id} level ${index + 1} carries a generated subtitle`
      );
    }
  }
}

console.log("kids-level-contract: levels come from content, the count is not borrowed, subtitles are authored");
