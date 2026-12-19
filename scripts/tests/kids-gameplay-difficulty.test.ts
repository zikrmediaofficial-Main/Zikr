import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getZikrRunnerLevels, getZikrRunnerRules } from "../../src/lib/games/zikr-runner";
import { getZikrRoadRules } from "../../src/lib/games/zikr-road";
import { getZikrJumpRules, getZikrJumpLevels } from "../../src/lib/games/zikr-jump";
import { getHilalFlyRules, getHilalFlyLevels } from "../../src/lib/games/hilal-fly";
import { getGoodDeedsRules } from "../../src/lib/games/good-deeds";
import { getMosqueCleanupRules } from "../../src/lib/games/mosque-cleanup";
import { getZikrColoringRules, getZikrColoringSheetIndex } from "../../src/lib/games/zikr-coloring";
import { getVersePuzzleRules } from "../../src/lib/games/verse-puzzle";
import { getMosqueAdventureRules } from "../../src/lib/games/mosque-adventure";
import { getVerifiedMemoryPairs } from "../../src/lib/games/verified-content";
import { getLevelPressure } from "../../src/lib/games/level-pressure";
import { KIDS_LEVEL_COUNT } from "../../src/lib/games/kids-level-system";
import { getGameLevelCount } from "../../src/lib/games/level-counts";

const difficulties = ["easy", "normal", "hard"] as const;
const runner = difficulties.map(getZikrRunnerRules);
assert.ok(runner[0].speed < runner[1].speed && runner[1].speed < runner[2].speed, "Runner speed must increase by difficulty");
assert.ok(runner[0].goalDistance < runner[1].goalDistance && runner[1].goalDistance < runner[2].goalDistance, "Runner goal distance must increase by difficulty");
assert.ok(runner[0].obstacleInterval > runner[1].obstacleInterval && runner[1].obstacleInterval > runner[2].obstacleInterval, "Runner obstacles must appear more frequently at higher difficulty");
assert.ok(runner[0].lives > runner[1].lives && runner[1].lives > runner[2].lives, "Runner lives must decrease by difficulty");

const road = difficulties.map(getZikrRoadRules);
assert.ok(road[0].speed < road[1].speed && road[1].speed < road[2].speed, "Road speed must increase by difficulty");
assert.ok(road[0].hazardInterval > road[1].hazardInterval && road[1].hazardInterval > road[2].hazardInterval, "Road hazards must become more frequent at higher difficulty");
assert.ok(road[0].mistakePenalty < road[1].mistakePenalty && road[1].mistakePenalty < road[2].mistakePenalty, "Road penalties must increase by difficulty");
assert.ok(road[0].checkpointDistances.length < road[1].checkpointDistances.length && road[1].checkpointDistances.length < road[2].checkpointDistances.length, "Road must add learning checkpoints at higher difficulty");

const jump = difficulties.map(getZikrJumpRules);
assert.ok(jump[0].lives > jump[1].lives && jump[1].lives > jump[2].lives, "Jump lives must decrease by difficulty");
assert.ok(jump[0].gravity < jump[1].gravity && jump[1].gravity < jump[2].gravity, "Jump gravity must increase by difficulty");
assert.ok(jump[0].horizontalSpeed < jump[1].horizontalSpeed && jump[1].horizontalSpeed < jump[2].horizontalSpeed, "Jump horizontal speed must increase by difficulty");
const jumpLevels = difficulties.map(getZikrJumpLevels);
// The catalogue's number, not the shared thirty-level constant: each game exposes the levels its
// content authored, and every difficulty exposes the same set.
assert.equal(jumpLevels[0].length, getGameLevelCount("zikr-jump"), "Easy Jump must expose its authored level catalog");
assert.ok(jumpLevels.every(levels => levels.length === jumpLevels[0].length), "Jump must expose the same levels at every difficulty");
assert.ok(jumpLevels[0].every(level => level.hazards.length === 0), "Easy Jump must omit hazards");
const jumpHazards = jumpLevels.map(levels => levels.reduce((sum, level) => sum + level.hazards.length, 0));
assert.ok(jumpHazards[0] < jumpHazards[1] && jumpHazards[1] < jumpHazards[2], "Jump hazard count must rise by difficulty");

const hilal = difficulties.map(getHilalFlyRules);
assert.ok(hilal[0].speed < hilal[1].speed && hilal[1].speed < hilal[2].speed, "Crescent Flight speed must increase by difficulty");
assert.ok(hilal[0].gapHeight > hilal[1].gapHeight && hilal[1].gapHeight > hilal[2].gapHeight, "Crescent Flight openings must narrow by difficulty");
assert.ok(hilal[0].spawnInterval > hilal[1].spawnInterval && hilal[1].spawnInterval > hilal[2].spawnInterval, "Crescent Flight obstacles must spawn more frequently at higher difficulty");
assert.ok(hilal[0].lives > hilal[1].lives && hilal[1].lives > hilal[2].lives, "Crescent Flight lives must decrease by difficulty");
const hilalLevels = difficulties.map(getHilalFlyLevels);
assert.equal(hilalLevels[0].length, getGameLevelCount("hilal-fly"), "Crescent Flight must retain its authored level catalog");
assert.ok(hilalLevels.every(levels => levels.length === hilalLevels[0].length), "Crescent Flight must expose the same levels at every difficulty");

const deeds = difficulties.map(difficulty => getGoodDeedsRules(difficulty, 0));
assert.deepEqual(deeds.map(rule => rule.sceneCount), [3, 4, 5], "Good Deeds scene count must increase by difficulty");
const cleanup = difficulties.map(difficulty => getMosqueCleanupRules(difficulty, 0));
assert.deepEqual(cleanup.map(rule => rule.itemCount), [5, 8, 10], "Cleanup item count must increase by difficulty");
assert.ok(cleanup[0].mistakePenalty < cleanup[1].mistakePenalty && cleanup[1].mistakePenalty < cleanup[2].mistakePenalty, "Cleanup penalties must increase by difficulty");
const coloring = difficulties.map(difficulty => getZikrColoringRules(difficulty, 0));
assert.deepEqual(coloring.map(rule => rule.regionTarget), [6, 8, 9], "Coloring region target must increase by difficulty");
assert.ok(coloring[0].completionBonus < coloring[1].completionBonus && coloring[1].completionBonus < coloring[2].completionBonus, "Coloring completion reward must increase by difficulty");
for (const difficulty of difficulties) {
  const reachable = Array.from({ length: KIDS_LEVEL_COUNT }, (_, level) => getZikrColoringSheetIndex(difficulty, level, 6));
  assert.equal(new Set(reachable).size, 6, "Every Coloring difficulty must reach all six scenes");
}

// The road's scarcity is its cargo: a hit breaks a lantern, and the last one ends
// the run. Harder roads carry fewer, so the same mistake costs more.
const roadCargo = difficulties.map(getZikrRoadRules);
assert.ok(roadCargo[0].lanterns > roadCargo[1].lanterns && roadCargo[1].lanterns > roadCargo[2].lanterns, "ZIKR Road must carry fewer lanterns at higher difficulty");
assert.ok(roadCargo[2].lanterns >= 1, "ZIKR Road must always carry at least one lantern");

// The action games used modulo arithmetic to vary a level, which made every sixth
// or fourth level a repeat. The shape must climb from level 1 to level 30 at every
// difficulty, not cycle, or the thirty levels are the same few levels in a loop.
for (const difficulty of difficulties) {
  const runnerLevels = getZikrRunnerLevels(difficulty);
  for (let level = 1; level < runnerLevels.length; level += 1) {
    assert.ok(
      runnerLevels[level].speedMultiplier >= runnerLevels[level - 1].speedMultiplier,
      "Runner speed must never drop back at level " + (level + 1) + " (" + difficulty + ")"
    );
    assert.ok(
      runnerLevels[level].hazardMultiplier >= runnerLevels[level - 1].hazardMultiplier,
      "Runner hazard density must never drop back at level " + (level + 1) + " (" + difficulty + ")"
    );
  }
  assert.ok(
    runnerLevels[runnerLevels.length - 1].speedMultiplier > runnerLevels[0].speedMultiplier,
    "Runner's last level must be faster than its first (" + difficulty + ")"
  );

  const jumpLevels = getZikrJumpLevels(difficulty);
  for (let level = 1; level < jumpLevels.length; level += 1) {
    const previous = jumpLevels[level - 1].platforms;
    const current = jumpLevels[level].platforms;
    assert.ok(current.length >= previous.length, "Jump may not ask for fewer platforms as the levels climb (" + difficulty + ")");
    assert.ok(
      current[0].y - current[1].y >= previous[0].y - previous[1].y,
      "Jump's gaps may not close back up at level " + (level + 1) + " (" + difficulty + ")"
    );
  }

  const flyLevels = getHilalFlyLevels(difficulty);
  for (let level = 1; level < flyLevels.length; level += 1) {
    assert.ok(
      flyLevels[level].gapScale <= flyLevels[level - 1].gapScale,
      "Crescent Flight's gaps may not reopen at level " + (level + 1) + " (" + difficulty + ")"
    );
  }
}

const verse = difficulties.map(getVersePuzzleRules);
assert.equal(verse[0].allowHint, true, "Easy Verse Puzzle must allow hints");
assert.equal(verse[1].allowHint, false, "Normal Verse Puzzle must disable hints");
assert.equal(verse[2].allowHint, false, "Hard Verse Puzzle must disable hints");
assert.equal(verse[2].resetOnMistake, true, "Hard Verse Puzzle must restart the word order after a mistake");
assert.ok(verse[0].mistakePenalty < verse[1].mistakePenalty && verse[1].mistakePenalty < verse[2].mistakePenalty, "Verse Puzzle penalties must increase by difficulty");

const memoryPairs = getVerifiedMemoryPairs();
const distinctDhikrCount = new Set(memoryPairs.map(pair => pair.dhikr.trim())).size;
assert.equal(memoryPairs.length, 11, "Memory must use all 11 verified source pairs");
assert.ok(distinctDhikrCount >= 6, "Memory source pool must contain enough distinct dhikr for its hard boards");
const learningSource = readFileSync("src/features/kids/components/games/kids-learning-games.tsx", "utf8");
// The per-level targets used to be literals in the runtime, and the levels cycled
// because of it. They live in the level curve now, so the rule is asserted there:
// the target must still rise with difficulty and now also climb with the level.
const memoryGoals = difficulties.map(difficulty => getLevelPressure("zikr-memory", difficulty, 0).goal ?? 0);
assert.ok(memoryGoals[0] < memoryGoals[1] && memoryGoals[1] < memoryGoals[2], "Memory must increase its pair target by difficulty");
// Checked over the levels the game has. It used to ask about level 12 of a game with three
// boards, and the clamp answered for a level that does not exist.
const memoryLevels = getGameLevelCount("zikr-memory") ?? 1;
assert.ok(
  (getLevelPressure("zikr-memory", "easy", memoryLevels - 1).goal ?? 0) > (getLevelPressure("zikr-memory", "easy", 0).goal ?? 0),
  "Memory boards must grow as the levels climb, not alternate"
);
assert.match(learningSource, /const pairTarget = Math\.max\(2, Math\.min\(pairs\.length, pressure\.goal \?\? 3\)\)/, "Memory board size must come from the level curve");

const wuduSteps = difficulties.map(difficulty => getLevelPressure("wudu-challenge", difficulty, 0).goal ?? 0);
assert.ok(wuduSteps[0] < wuduSteps[1] && wuduSteps[1] < wuduSteps[2], "Wudu step count must change by difficulty");
assert.equal(wuduSteps[2], 9, "Wudu on hard must ask for the full verified sequence");
assert.match(learningSource, /const stepCount = Math\.max\(3, Math\.min\(content\.steps\.length, pressure\.goal \?\? 5\)\)/, "Wudu sequence length must come from the level curve");

const quizQuestions = difficulties.map(difficulty => getLevelPressure("zikr-quiz", difficulty, 0).goal ?? 0);
assert.ok(quizQuestions[0] < quizQuestions[1] && quizQuestions[1] < quizQuestions[2], "Quiz question count must change by difficulty");
assert.match(learningSource, /const count = Math\.max\(4, Math\.min\(allQuestions\.length, pressure\.goal \?\? 5\)\)/, "Quiz question count must come from the level curve");

const mosqueAdventure = difficulties.map(getMosqueAdventureRules);
assert.deepEqual(
  mosqueAdventure.map(rule => rule.nodeCount),
  [5, 6, 7],
  "Mosque Adventure must add stations at higher difficulty",
);
assert.deepEqual(
  mosqueAdventure.map(rule => rule.questionStationIndexes),
  [[1, 3], [1, 3, 5], [1, 3, 5]],
  "Mosque Adventure checkpoints must follow the configured route",
);
assert.deepEqual(
  mosqueAdventure.map(rule => rule.mistakePenalty),
  [0, 35, 70],
  "Mosque Adventure mistake penalties must increase by difficulty",
);

const letterLabSource = readFileSync(
  "src/features/kids/components/games/kids-letter-lab.tsx",
  "utf8",
);
assert.match(
  letterLabSource,
  /const choiceCount: Record<GameDifficulty, number> = \{\s*easy: 3,\s*normal: 4,\s*hard: 5,\s*\}/,
  "Letter Lab must present more choices at each difficulty",
);
assert.match(
  letterLabSource,
  /getLetterLabChoices\(levelIndex, choiceCount\[difficulty\]\)/,
  "Letter Lab runtime must use the selected difficulty to build its choices",
);
const letterLabCatalog = JSON.parse(
  readFileSync("src/lib/games/level-catalog.data.json", "utf8"),
);
const letterLabLevels = letterLabCatalog.games.find(
  (game: { game: string }) => game.game === "letter-lab",
).levels;
assert.deepEqual(
  [...new Set(letterLabLevels.map((level: { distractors: string[] }) => level.distractors.length))],
  [4],
  "every Letter Lab level must carry four distractors, or the 3/4/5 difficulty counts stop being reachable",
);

console.log("Kids gameplay difficulty contract passed for all 13 games, including Mosque Adventure and Letter Lab.");
