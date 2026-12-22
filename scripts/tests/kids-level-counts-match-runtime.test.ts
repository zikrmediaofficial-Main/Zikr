import assert from "node:assert/strict";

import { GAME_REGISTRY, type GameId } from "../../src/lib/games/registry";
import {
  getAuthoredLevelCount,
  getDisplayLevelCount,
  getDisplayLevelTotal,
  getRuntimeLevelCount,
} from "../../src/lib/games/level-counts";

/**
 * The shelf and the runtime must print the same number.
 *
 * This is the assertion that stops the contradiction coming back. The shelf printed "levels
 * being written" for twelve of fourteen games while those games' own runtimes labelled every
 * round "المستوى n/30" - two numbers for one fact, both visible to a child, because the card
 * read one file and the runtime read another.
 *
 * The rule: for every registered game, the number the shelf prints is the number its runtime
 * walks. `getDisplayLevelCount` may prefer an authored catalogue, but only where that
 * catalogue is the same source the runtime reads, so the two can never disagree. A game that
 * declares no level progression returns null from both, and that is the honest answer rather
 * than a borrowed number - alexandria-taxi is a shift with five passengers, not a level run.
 */

const GAME_IDS = Object.keys(GAME_REGISTRY) as GameId[];

assert.ok(GAME_IDS.length > 0, "the registry must hold games, or this check proves nothing");

for (const gameId of GAME_IDS) {
  assert.equal(
    getDisplayLevelCount(gameId),
    getRuntimeLevelCount(gameId),
    `${gameId}: the shelf prints ${String(getDisplayLevelCount(gameId))} while its runtime walks ` +
      `${String(getRuntimeLevelCount(gameId))} - one fact, two numbers, both on screen`,
  );
}

// The authored catalogue may only be preferred where it is the same source the runtime reads.
for (const gameId of GAME_IDS) {
  const authored = getAuthoredLevelCount(gameId);
  if (authored === null) continue;
  assert.equal(
    authored,
    getRuntimeLevelCount(gameId),
    `${gameId}: an authored catalogue of ${authored} is preferred over a runtime of ` +
      `${String(getRuntimeLevelCount(gameId))}, so the card would print a number no player meets`,
  );
}

// A shift declares no level run, and nothing may invent one for it.
assert.equal(getDisplayLevelCount("alexandria-taxi"), null, "the taxi is a shift, not a level run");

// The summary sums the cards, so it cannot disagree with them.
assert.equal(
  getDisplayLevelTotal(GAME_IDS),
  GAME_IDS.reduce((sum, gameId) => sum + (getDisplayLevelCount(gameId) ?? 0), 0),
  "the shelf summary must be the sum of the numbers its cards print",
);

const declared = GAME_IDS.filter(gameId => getDisplayLevelCount(gameId) !== null);
assert.ok(
  declared.length >= GAME_IDS.length - 1,
  `only ${declared.length} of ${GAME_IDS.length} games declare a level count; the shelf would say ` +
    `"levels being written" for the rest`,
);

console.log(
  `Kids level counts: ${GAME_IDS.length} games read, ${declared.length} declare a level run, ` +
    `total ${getDisplayLevelTotal(GAME_IDS)} levels, and every card matches its runtime.`,
);
