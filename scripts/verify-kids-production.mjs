#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { stripComments } from "./lib/source-code.mjs";

// Every file this reads is source, and every assertion is that a call, an import or a token is
// present in it. A comment naming that token is not the token, so the reads strip comments before
// anything is matched. stripComments keeps every offset and line number, so a failure still points
// at the line a person will find.
const readSource = (path) => stripComments(readFileSync(path, "utf8"));

const failures = [];
const read = (path) => {
  if (!existsSync(path)) {
    failures.push(`missing kids production file: ${path}`);
    return "";
  }
  return readSource(path);
};

const registry = read("src/lib/games/registry.ts");
const stage = read("src/features/kids/components/games/world-game-stage.tsx");
const index = read("src/features/kids/components/games/games-index.tsx");
const page = read("src/app/(ar)/kids/games/page.tsx");
const shell = read("src/features/kids/components/games/game-shell.tsx");
const letterLab = read("src/features/kids/components/games/kids-letter-lab.tsx");
const packageJson = JSON.parse(read("package.json"));

const expectedIds = [
  "zikr-runner", "zikr-memory", "wudu-challenge", "verse-puzzle",
  "zikr-quiz", "mosque-adventure", "zikr-road", "zikr-jump",
  "good-deeds", "hilal-fly", "mosque-cleanup", "letter-lab", "zikr-coloring",
];

for (const id of expectedIds) {
  if (!registry.includes(`"${id}"`)) failures.push(`registry missing game: ${id}`);
  if (!stage.includes(`"${id}"`)) failures.push(`unified game stage missing game: ${id}`);
}
if (!registry.includes('difficulties: ["easy", "normal", "hard"] as const')) failures.push("registry must expose all three difficulties");
if (!registry.includes('supportedAgeGroups: ["3-5", "6-8", "9-12"] as const')) failures.push("registry must preserve the full child age range where applicable");

if (!index.includes('fetch("/api/kids/games/progress"')) failures.push("games index must retain progress loading");
if (!index.includes("bestScores")) failures.push("games index must render persisted best scores");
// This asserted the identifier "filtered.length", which the games index stopped using when the
// rendered list was renamed to listGames - the filtering and the empty state are both still there.
// Asserting a variable name is what let a rename look like a regression, so this asserts the two
// behaviours instead: a filter over the game definitions, and an empty-state branch on the list it
// produces.
if (!/normalizeKidsGameSearch\(query\)/.test(index)) failures.push("games index must retain its search filter: the query is normalised before it is compared");
if (!/\.length === 0/.test(index)) failures.push("games index must retain its empty state");
if (!page.includes("ContentGuide")) failures.push("kids games page must retain the educational safety guide");
if (!shell.includes("syncQueuedGameResults")) failures.push("game shell must retain offline result synchronization");
if (!letterLab.includes('getKidsLevelMeta("letter-lab"') || !letterLab.includes("onResult({")) failures.push("Letter Lab must use canonical level metadata and shared result submission.");

for (const script of [
  "kids:memory:check", "kids:wudu:check", "kids:verse:check", "kids:quiz:check",
  "kids:mosque:check", "kids:road:check", "kids:jump:check", "kids:hilal:check", "kids:games:check",
]) {
  if (!packageJson.scripts?.[script]) failures.push(`missing verification script: ${script}`);
}
if (!packageJson.scripts?.["kids:games:check"]?.includes("verify-kids-games-final")) failures.push("kids:games:check must use the final unified games verifier");
if (!packageJson.scripts?.verify?.includes("pnpm kids:games:check")) failures.push("verify must include kids games verification");
if (!packageJson.scripts?.["verify:pr"]?.includes("pnpm kids:games:check")) failures.push("verify:pr must include kids games verification");

if (existsSync("scripts/verify-kids-games-final.ts")) {
  const check = spawnSync("pnpm", ["exec", "tsx", "scripts/verify-kids-games-final.ts"], { encoding: "utf8" });
  if (check.status !== 0) {
    failures.push("verify-kids-games-final.ts failed when executed");
    if (check.stderr?.trim()) console.error(check.stderr.trim());
  }
} else {
  failures.push("scripts/verify-kids-games-final.ts is missing");
}

if (failures.length) {
  console.error("KIDS_PRODUCTION_CHECK_FAILED");
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}
console.log("✅ Phase 15 Kids production checks passed");
