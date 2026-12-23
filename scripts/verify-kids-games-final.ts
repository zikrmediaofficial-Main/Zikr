import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getGameLevelCount } from "../src/lib/games/level-counts";
import { getZikrRunnerRules } from "../src/lib/games/zikr-runner";
import { getZikrRoadRules } from "../src/lib/games/zikr-road";
import { getZikrJumpRules } from "../src/lib/games/zikr-jump";
import { getHilalFlyRules } from "../src/lib/games/hilal-fly";
import { getGoodDeedsRules } from "../src/lib/games/good-deeds";
import { getMosqueCleanupRules } from "../src/lib/games/mosque-cleanup";
import { getZikrColoringRules } from "../src/lib/games/zikr-coloring";
import { KIDS_LEVEL_COUNT, getKidsLevelMeta } from "../src/lib/games/kids-level-system";
import { stripComments } from "./lib/source-code.mjs";

// Every file this reads is source, and every assertion is that a call, an import or a token is
// present in it. A comment naming that token is not the token, so the reads strip comments before
// anything is matched. stripComments keeps every offset and line number, so a failure still points
// at the line a person will find.
const readSource = (path: string) => stripComments(readFileSync(path, "utf8"));

const root = process.cwd();

const legacySubmitResultRoute = readFileSync(
  join(root, "src/app/api/kids/games/submit-result/route.ts"),
  "utf8",
);
const currentScoreRoute = readFileSync(
  join(root, "src/app/api/kids/games/score/route.ts"),
  "utf8",
);
const boundedJsonBodyReader = readFileSync(
  join(root, "src/lib/request/bounded-json-body.ts"),
  "utf8",
);
const boundedBodyCall = "readBoundedJsonBody(request, MAX_REQUEST_BODY_BYTES)";
const hasUnboundedBodyRead = (source: string) =>
  ["request.text(", "request.json(", "request.arrayBuffer("].some((marker) => source.includes(marker));
if (
  !legacySubmitResultRoute.includes(boundedBodyCall) ||
  !currentScoreRoute.includes(boundedBodyCall) ||
  hasUnboundedBodyRead(legacySubmitResultRoute) ||
  hasUnboundedBodyRead(currentScoreRoute) ||
  !boundedJsonBodyReader.includes("MAX_REQUEST_BODY_BYTES = 16_384") ||
  !boundedJsonBodyReader.includes("request.body.getReader()") ||
  !boundedJsonBodyReader.includes("totalBytes > maxBytes") ||
  !boundedJsonBodyReader.includes("reader.cancel()") ||
  !boundedJsonBodyReader.includes("JSON.parse(decoded)")
) {
  throw new Error("Kids result endpoints must use the shared streaming JSON reader and enforce the 16 KiB limit before parsing.");
}
const required = [
  "src/features/kids/components/games/kids-game-kit.tsx",
  "src/features/kids/components/games/kids-action-runner-road.tsx",
  "src/features/kids/components/games/kids-action-adventure.tsx",
  "src/features/kids/components/games/kids-learning-games.tsx",
  "src/features/kids/components/games/use-managed-timeouts.ts",
  "src/features/kids/components/games/kids-values-coloring.tsx",
  "src/features/kids/components/games/kids-letter-lab.tsx",
  "src/features/kids/components/games/world-game-stage.tsx",
  "src/features/kids/components/games/game-shell.tsx",
  "src/lib/games/game-missions.ts",
  "src/features/kids/components/games/kids-game-art.tsx",
  "supabase/migrations/20261002211738_20261003010000_kids_games_level_catalog.sql",
  "supabase/migrations/20261020224251_kids_games_level_catalog_extend_to_30.sql",
  "src/features/kids/components/games/kids-game-visuals.tsx",
  "supabase/migrations/20261002212922_20261003030000_kids_games_gameplay_visual_catalog.sql",
  "src/lib/games/zikr-runner.ts",
  "src/lib/games/zikr-road.ts",
  "src/lib/games/zikr-jump.ts",
  "src/lib/games/hilal-fly.ts",
  "src/lib/games/good-deeds.ts",
  "src/lib/games/mosque-cleanup.ts",
  "src/lib/games/zikr-coloring.ts",
];

const legacy = [
  "src/features/kids/components/games/zikr-runner-game.tsx",
  "src/features/kids/components/games/zikr-memory-game.tsx",
  "src/features/kids/components/games/wudu-challenge-game.tsx",
  "src/features/kids/components/games/verse-puzzle-game.tsx",
  "src/features/kids/components/games/zikr-quiz-game.tsx",
  "src/features/kids/components/games/mosque-adventure-game.tsx",
  "src/features/kids/components/games/zikr-road-game.tsx",
  "src/features/kids/components/games/zikr-jump-game.tsx",
  "src/features/kids/components/games/hilal-fly-game.tsx",
  "src/lib/games/zikr-runner/runner-scene.ts",
  "src/lib/games/mosque-adventure/adventure-scene.ts",
  "src/lib/games/wudu-challenge/ordering-scene.ts",
  "src/lib/games/verse-puzzle/verse-scene.ts",
  "src/lib/games/good-deeds/deeds-component.tsx",
  "src/lib/games/zikr-coloring/coloring-component.tsx",
  "src/lib/games/zikr-quiz/quiz-component.tsx",
  "src/lib/games/mosque-cleanup/cleanup-scene.ts",
  "src/features/kids/components/games/arcade-game.tsx",
  "src/lib/games/arcade/arcade-scene.ts",
];

const missing = required.filter(path => !existsSync(join(root, path)));
if (missing.length) throw new Error("Missing rebuilt game files: " + missing.join(", "));

const stale = legacy.filter(path => existsSync(join(root, path)));
if (stale.length) throw new Error("Legacy game runtimes still exist: " + stale.join(", "));

const stage = readSource(join(root, "src/features/kids/components/games/world-game-stage.tsx"));
const gameIds = [
  "zikr-runner", "zikr-memory", "wudu-challenge", "verse-puzzle",
  "zikr-quiz", "mosque-adventure", "zikr-road", "zikr-jump",
  "hilal-fly", "good-deeds", "mosque-cleanup", "letter-lab", "zikr-coloring",
] as const;
for (const id of gameIds) {
  if (!stage.includes('"' + id + '"')) {
    throw new Error("Unified stage is missing game route: " + id);
  }
}

if (KIDS_LEVEL_COUNT < 30) throw new Error("Kids level system must provide at least 30 levels.");

for (const gameId of gameIds) {
  for (const difficulty of ["easy", "normal", "hard"] as const) {
    const ids = new Set(Array.from({ length: KIDS_LEVEL_COUNT }, (_, index) => getKidsLevelMeta(gameId, difficulty, index).id));
    if (ids.size !== KIDS_LEVEL_COUNT) throw new Error("Duplicate generated level ids for " + gameId + "/" + difficulty);
  }
}

for (const difficulty of ["easy", "normal", "hard"] as const) {
  const runner = getZikrRunnerRules(difficulty);
  const road = getZikrRoadRules(difficulty);
  const jump = getZikrJumpRules(difficulty);
  const hilal = getHilalFlyRules(difficulty);
  const deeds = getGoodDeedsRules(difficulty);
  const cleanup = getMosqueCleanupRules(difficulty);
  const coloring = getZikrColoringRules(difficulty);

  if (!(runner.levelCount === getGameLevelCount("zikr-runner") && runner.speed > 0 && runner.goalDistance > 0 && runner.obstacleInterval > 0)) throw new Error("Invalid Runner progression rules for " + difficulty);
  if (!(road.levelCount === KIDS_LEVEL_COUNT && road.speed > 0 && road.goalDistance > 0 && road.checkpointDistances.length > 0)) throw new Error("Invalid Road progression rules for " + difficulty);
  if (!(jump.levelCount === KIDS_LEVEL_COUNT && jump.jumpVelocity > 0 && jump.gravity > 0)) throw new Error("Invalid Jump progression rules for " + difficulty);
  if (!(hilal.levelCount === KIDS_LEVEL_COUNT && hilal.speed > 0 && hilal.gapHeight > 0)) throw new Error("Invalid Hilal Fly progression rules for " + difficulty);
  if (!(deeds.levelCount === KIDS_LEVEL_COUNT && deeds.sceneCount >= 3 && deeds.rewardPerScene > 0)) throw new Error("Invalid Good Deeds progression rules for " + difficulty);
  if (!(cleanup.levelCount === KIDS_LEVEL_COUNT && cleanup.itemCount >= 5 && cleanup.mistakePenalty >= 0)) throw new Error("Invalid Cleanup progression rules for " + difficulty);
  if (!(coloring.levelCount === KIDS_LEVEL_COUNT && coloring.regionTarget >= 6 && coloring.completionBonus > 0)) throw new Error("Invalid Coloring progression rules for " + difficulty);
}

if (!readSource(join(root, "src/features/kids/components/games/kids-game-kit.tsx")).includes("KidCharacter")) throw new Error("Unified character system is missing.");
if (!readSource(join(root, "src/features/kids/components/games/kids-game-kit.tsx")).includes("StarToken")) throw new Error("Unified collectible system is missing.");
if (!readSource(join(root, "src/features/kids/components/games/game-shell.tsx")).includes("syncQueuedGameResults")) throw new Error("The existing offline result pipeline is no longer connected.");

const shellSource = readSource(join(root, "src/features/kids/components/games/game-shell.tsx"));
if (!shellSource.includes("getDailyMission") || !shellSource.includes("dailyMissionCompleted")) throw new Error("Daily mission integration is missing.");
if (!shellSource.includes("elapsedSeconds") || !shellSource.includes("roundTimeSeconds")) throw new Error("Round timing statistics are missing.");
const artIndexSource = readSource(join(root, "src/features/kids/components/games/games-index.tsx"));
if (!artIndexSource.includes("KidsGameArt")) throw new Error("Unique game art is not connected.");
const missionSource = readSource(join(root, "src/lib/games/game-missions.ts"));
if (!missionSource.includes("getDailyMission") || !missionSource.includes("getMissionProgress")) throw new Error("Game mission system is incomplete.");
const artSource = readSource(join(root, "src/features/kids/components/games/kids-game-art.tsx"));
for (const id of gameIds) if (!artSource.includes('case "' + id + '"')) throw new Error("Visual identity missing for " + id);
const migrationSource = readSource(join(root, "supabase/migrations/20261002211738_20261003010000_kids_games_level_catalog.sql"));
if (!migrationSource.includes("generate_series(1, 20)") || !migrationSource.includes("array['easy','normal','hard']")) throw new Error("Level catalog migration incomplete.");
const levelExtensionSource = readSource(join(root, "supabase/migrations/20261020224251_kids_games_level_catalog_extend_to_30.sql"));
if (!levelExtensionSource.includes("generate_series(21, 30)") || !levelExtensionSource.includes("'levelCount', 30")) throw new Error("Additive 30-level migration is incomplete.");
for (const id of gameIds.filter(id => id !== "letter-lab")) {
  if (!migrationSource.includes("('" + id + "'")) throw new Error("Migration catalog missing " + id);
}
const letterLabMigration = readSource(join(root, "supabase/migrations/20261022090000_add_letter_lab_to_kids_game_catalog.sql"));
for (const token of [
  "'letter-lab'",
  "INSERT INTO public.kids_games",
  "generate_series(1, 30)",
  "ARRAY['easy', 'normal', 'hard']",
  "ON CONFLICT (game_id, difficulty, level_no)",
  "configured_levels <> 90",
]) {
  if (!letterLabMigration.includes(token)) throw new Error("Letter Lab canonical catalog migration missing: " + token);
}

const letterLabRuntime = readSource(join(root, "src/features/kids/components/games/kids-letter-lab.tsx"));
if (!letterLabRuntime.includes('getKidsLevelMeta("letter-lab"') || !letterLabRuntime.includes("onResult({")) {
  throw new Error("Letter Lab must use canonical level metadata and the shared result submission pipeline.");
}
const worldStageSource = readSource(join(root, "src/features/kids/components/games/world-game-stage.tsx"));
if (!worldStageSource.includes('case "letter-lab":') || !worldStageSource.includes("<KidsLetterLabGame")) {
  throw new Error("Letter Lab runtime is not connected to the canonical game stage.");
}

const visuals = readSource(join(root, "src/features/kids/components/games/kids-game-visuals.tsx"));
for (const id of gameIds) if (!visuals.includes('case "' + id + '"')) throw new Error("Dedicated visual world missing for " + id);
const kit = readSource(join(root, "src/features/kids/components/games/kids-game-kit.tsx"));
for (const scene of ["scene-moon-sky.webp", "scene-mosque-courtyard.webp", "scene-night-garden.webp"]) {
  if (!kit.includes(scene)) throw new Error("High-resolution game background is not connected: " + scene);
}
if (kit.includes("aspect-[16/9]") || !kit.includes("min-h-[460px]") || !kit.includes("max-w-5xl") || !kit.includes("overflow-hidden") || !kit.includes("backgroundSize: \"cover\"")) throw new Error("Responsive content-driven game stage contract is incomplete.");
const tone = readSource(join(root, "src/lib/games/tone-feedback.ts"));
if (!tone.includes("this.music?.pause()") || !tone.includes("this.music.play()")) throw new Error("Mute/unmute audio recovery is incomplete.");
const runtimeFiles: Record<string, string> = {
  "src/features/kids/components/games/kids-action-runner-road.tsx": "zikr-runner,zikr-road",
  "src/features/kids/components/games/kids-action-adventure.tsx": "zikr-jump,hilal-fly,mosque-adventure",
  "src/features/kids/components/games/kids-learning-games.tsx": "zikr-memory,wudu-challenge,verse-puzzle,zikr-quiz",
  "src/features/kids/components/games/kids-values-coloring.tsx": "good-deeds,mosque-cleanup,zikr-coloring",
};
for (const [path, ids] of Object.entries(runtimeFiles)) {
  const source = readSource(join(root, path));
  for (const id of ids.split(",")) if (!source.includes('<KidsGameWorld gameId="' + id + '" />')) throw new Error("World scene is not mounted for " + id);
}
const learning = readSource(join(root, "src/features/kids/components/games/kids-learning-games.tsx"));

const managedTimeouts = readSource(join(root, "src/features/kids/components/games/use-managed-timeouts.ts"));
const runnerRoadSource = readSource(join(root, "src/features/kids/components/games/kids-action-runner-road.tsx"));
const adventureSource = readSource(join(root, "src/features/kids/components/games/kids-action-adventure.tsx"));
const valuesTimerSource = readSource(join(root, "src/features/kids/components/games/kids-values-coloring.tsx"));
if (!managedTimeouts.includes("useEffect(() => () => clearPendingTimeouts(), [clearPendingTimeouts, resetKey]);")) {
  throw new Error("Shared game timeout manager must cancel callbacks when a round changes or unmounts.");
}
const timerContracts = [
  ["Wudu", learning.split("export function WuduChallengeGame")[1]?.split("export function VersePuzzleGame")[0] ?? "", 1],
  ["Verse Puzzle", learning.split("export function VersePuzzleGame")[1]?.split("export function ZikrQuizGame")[0] ?? "", 2],
  ["Quiz", learning.split("export function ZikrQuizGame")[1] ?? "", 2],
  ["Runner", runnerRoadSource.split("export function ZikrRunnerGame")[1]?.split("export function ZikrRoadGame")[0] ?? "", 1],
  ["Road", runnerRoadSource.split("export function ZikrRoadGame")[1] ?? "", 1],
  ["Mosque Adventure", adventureSource.split("export function MosqueAdventureGame")[1] ?? "", 2],
  ["Good Deeds", valuesTimerSource.split("export function GoodDeedsGame")[1]?.split("export function MosqueCleanupGame")[0] ?? "", 1],
  ["Cleanup", valuesTimerSource.split("export function MosqueCleanupGame")[1]?.split("export function ZikrColoringGame")[0] ?? "", 1],
  ["Coloring", valuesTimerSource.split("export function ZikrColoringGame")[1] ?? "", 1],
] as const;
for (const [name, source, timerCount] of timerContracts) {
  if (!source.includes("useManagedTimeouts(") || source.includes("window.setTimeout(")
    || (source.split("scheduleTimeout(").length - 1) !== timerCount) {
    throw new Error(name + " must cancel stale delayed callbacks across restart, difficulty/level changes, and unmount.");
  }
}

if (!learning.includes("useHint") && !learning.includes("useVerseHint")) throw new Error("Hint mechanics missing from learning games.");
if (!learning.includes("useFiftyFifty")) throw new Error("Quiz 50/50 mechanic missing.");
if (!learning.includes("getVerifiedWuduContent")) throw new Error("Verified Wudu content path missing.");
const memoryGlossary = learning.split("const MEMORY_SITUATIONS_EN: Record<string, string> = {")[1]?.split("};")[0] ?? "";
if ((memoryGlossary.match(/: "/g) ?? []).length !== 11) {
  throw new Error("Every verified Memory situation needs a matching English label.");
}
const memoryRuntime = learning.split("export function ZikrMemoryGame")[1]?.split("export function WuduChallengeGame")[0] ?? "";
if (!memoryRuntime.includes('useManagedTimeouts(difficulty + ":" + restartToken + ":" + levelIndex, paused)')
  || !memoryRuntime.includes("const { scheduleTimeout, clearPendingTimeouts } = useManagedTimeouts(")
  || (memoryRuntime.match(/scheduleTimeout\(/g) ?? []).length !== 3
  || memoryRuntime.includes("window.setTimeout(")) {
  throw new Error("Memory hint, mismatch, and level timers must use pause-aware managed scheduling and cleanup.");
}
if (!learning.includes("const pairs = useMemo(() => getVerifiedMemoryPairs(), []);")) {
  throw new Error("Memory must memoize the verified pair pool so rerenders do not rebuild its board selection inputs.");
}
if (!learning.includes("aria-label={cardAccessibleLabel}") || !learning.includes("aria-pressed={visible}")) {
  throw new Error("Memory cards must expose their flipped state and accessible name.");
}
if (!learning.includes('label={isEnglish ? "Pairs " + matched.length / 2 + "/" + pairTarget : "الأزواج " + matched.length / 2 + "/" + pairTarget}')) {
  throw new Error("Memory progress must identify matched-pair progress, not label it as the overall level.");
}
if (learning.split("const { isEnglish } = useLanguage();").length - 1 !== 4) {
  throw new Error("All four learning games must use the selected interface language.");
}
for (const marker of [
  "ZIKR Memory",
  "Wudu Challenge",
  "Verse Puzzle",
  "ZIKR Quiz",
  "MEMORY_SITUATIONS_EN",
  "Dhikr phrases remain in their verified Arabic wording.",
  "Step wording remains in the verified Arabic source.",
  "Quran text is kept in its verified original Arabic wording.",
  "Question text and answer choices remain in their verified original Arabic wording."
]) {
  if (!learning.includes(marker)) throw new Error("Learning game localization/source-preservation contract missing: " + marker);
}
const values = readSource(join(root, "src/features/kids/components/games/kids-values-coloring.tsx"));
const coloringRulesSource = readSource(join(root, "src/lib/games/zikr-coloring.ts"));
if (!values.includes("actionSteps")) throw new Error("Good Deeds multi-step interaction missing.");
const deedCatalog = values.split("const DEEDS: Deed[] = [")[1]?.split("];")[0] ?? "";
const cleanupItemsCatalog = values.split("const CLEANUP_ITEMS: CleanupItem[] = [")[1]?.split("];")[0] ?? "";
const cleanupZonesCatalog = values.split("const CLEANUP_ZONES: CleanupZone[] = [")[1]?.split("];")[0] ?? "";
const coloringCatalog = values.split("const COLORING_SHEETS: ColoringSheet[] = [")[1]?.split("];")[0] ?? "";
if ((deedCatalog.match(/, titleEn:/g) ?? []).length !== 12 || (deedCatalog.match(/descriptionEn:/g) ?? []).length !== 12) {
  throw new Error("All Good Deeds scenes need English titles and descriptions.");
}
if ((cleanupItemsCatalog.match(/nameEn:/g) ?? []).length !== 16 || (cleanupZonesCatalog.match(/titleEn:/g) ?? []).length !== 4) {
  throw new Error("All Cleanup items and zones need English labels.");
}
// The three values-game titles are localized content: they live in the catalogue and
// are selected by the chosen language. This asserts that new contract, not a weaker one.
if (
  !values.includes("useLanguage") ||
  !values.includes('title={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.good-deeds-adventure")}') ||
  !values.includes('title={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.organize-the-place")}') ||
  !values.includes('title={t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-values-coloring.zikr-coloring-studio")}')
) {
  throw new Error("All three values games must localize their active gameplay interface.");
}
if ((coloringCatalog.match(/, titleEn:/g) ?? []).length !== 10 || (coloringCatalog.match(/subtitleEn:/g) ?? []).length !== 10) {
  throw new Error("All ten Coloring scenes need English titles and descriptions.");
}
const coloringSheetIds = [...coloringCatalog.matchAll(/id: "([^"]+)"/g)].map(match => match[1]);
if (coloringSheetIds.length < 6 || new Set(coloringSheetIds).size !== coloringSheetIds.length) {
  throw new Error("Coloring requires at least six unique artwork scenes.");
}
if (!coloringRulesSource.includes("getZikrColoringSheetIndex") || !values.includes("getZikrColoringSheetIndex(difficulty, levelIndex, COLORING_SHEETS.length)")) {
  throw new Error("Coloring must select art through the difficulty-aware scene rotation.");
}
if (!values.includes('role: "button" as const') || !values.includes("tabIndex: 0") || !values.includes("onKeyDown: (event: ReactKeyboardEvent<SVGElement>)")) {
  throw new Error("Coloring regions must be accessible by keyboard, not only pointer.");
}
if (!values.includes("onDragStart") || !values.includes("onDrop")) throw new Error("Mosque Cleanup drag-and-drop interaction missing.");
if (!values.includes("mixColor")) throw new Error("Color mixing interaction missing.");
const gameplayMigration = readSource(join(root, "supabase/migrations/20261002212922_20261003030000_kids_games_gameplay_visual_catalog.sql"));
if (!gameplayMigration.includes("gameplayVersion", 0) || !gameplayMigration.includes("visualVersion")) throw new Error("Gameplay/visual catalog migration is incomplete.");

const registry = readSource(join(root, "src/lib/games/registry.ts"));
if (!registry.includes('difficulties: ["easy", "normal", "hard"] as const')) throw new Error("Registry does not expose all 3 difficulties.");
// The detail surface is the route file plus the client component it renders. The client moved
// out of page.tsx into kids-detail-client.tsx on 2026-12-15 so a registered game paints its
// shell before the network answers; the registry branch, the loader call and the 404 branch
// all moved with it. These assertions are about the surface, not about which of the two files
// holds the code, so they read both in render order. Nothing is relaxed: removing the code from
// both files still fails every assertion below.
const kidsDetailPage = [
  readSource(join(root, "src/app/(ar)/kids/[slug]/page.tsx")),
  readSource(join(root, "src/app/(ar)/kids/[slug]/kids-detail-client.tsx")),
].join("\n");
if (!kidsDetailPage.includes("const isLegacyGameActivity = content?.type === \"game\" && !gameConfig;")) {
  throw new Error("Legacy kids activities must be distinguished from registry-configured games.");
}
if (!kidsDetailPage.includes('isLegacyGameActivity && quizQuestions.length > 0')) {
  throw new Error("Published legacy game activities with questions must retain their quiz interaction.");
}
if (!kidsDetailPage.includes("content.metadata.activitySteps.map")) {
  throw new Error("Legacy kids game activities must render their authored activity steps.");
}
if (!kidsDetailPage.includes("!isEnglish && Array.isArray(content.metadata?.activitySteps)")) {
  throw new Error("Arabic-only legacy activity steps must not be injected into the English interface.");
}
if (kidsDetailPage.includes('isEnglish ? "Game unavailable"')) {
  throw new Error("Published legacy activities must not be discarded solely because they lack a registry gameId.");
}

console.log("Kids Games final check passed: 13 registered runtimes, 30 deterministic levels per game/difficulty, verified Letter Lab catalog migration, no legacy game runtimes, stabilized runtime rules, and preserved progress/offline shell.");
