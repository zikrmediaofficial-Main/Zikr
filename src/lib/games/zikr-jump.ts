import type { GameDifficulty } from "@/lib/games/registry";
import { getKidsLevelMeta } from "@/lib/games/kids-level-system";

export type JumpPlatform = { x: number; y: number; width: number };
export type JumpStar = { x: number; y: number };
export type JumpHazard = { platformIndex: number; offset: number };
export type ZikrJumpLevel = {
  id: string;
  titleAr: string;
  subtitleAr: string;
  theme: "dawn" | "garden" | "courtyard" | "sky" | "moon" | "gold";
  platforms: JumpPlatform[];
  stars: JumpStar[];
  hazards: JumpHazard[];
  goalPlatformIndex: number;
};
export type ZikrJumpRules = {
  levelCount: number;
  lives: number;
  gravity: number;
  jumpVelocity: number;
  horizontalSpeed: number;
  maxFallDistance: number;
  levelBonus: number;
  starReward: number;
  completionBonus: number;
  hazardPenalty: number;
};

/**
 * The eight climbs, authored.
 *
 * They used to be generated from the level number: the platform count stepped up every eighth
 * level, the gap grew 2.2px per level until it hit a cap, and the theme cycled through six. The
 * result was thirty levels in which the twenty-fifth was a configuration the child had already
 * climbed. These eight are the levels that exist: each has a platform count, a gap, a platform
 * width and a hazard count chosen together, and the last is harder than the first in every one
 * of those numbers.
 */
type JumpLevelSpec = { platforms: number; gap: number; width: number; hazards: number; theme: ZikrJumpLevel["theme"] };

const LEVEL_TABLE: JumpLevelSpec[] = [
  { platforms: 8, gap: 196, width: 240, hazards: 0, theme: "dawn" },
  { platforms: 9, gap: 202, width: 234, hazards: 0, theme: "garden" },
  { platforms: 9, gap: 210, width: 226, hazards: 1, theme: "courtyard" },
  { platforms: 10, gap: 218, width: 220, hazards: 1, theme: "sky" },
  { platforms: 11, gap: 226, width: 214, hazards: 2, theme: "moon" },
  { platforms: 11, gap: 236, width: 208, hazards: 2, theme: "gold" },
  { platforms: 12, gap: 246, width: 202, hazards: 3, theme: "dawn" },
  { platforms: 13, gap: 258, width: 196, hazards: 3, theme: "moon" },
];

const RULES: Record<GameDifficulty, ZikrJumpRules> = {
  easy: { levelCount: LEVEL_TABLE.length, lives: 5, gravity: 1450, jumpVelocity: 860, horizontalSpeed: 245, maxFallDistance: 2600, levelBonus: 260, starReward: 90, completionBonus: 900, hazardPenalty: 45 },
  normal: { levelCount: LEVEL_TABLE.length, lives: 4, gravity: 1525, jumpVelocity: 900, horizontalSpeed: 275, maxFallDistance: 2600, levelBonus: 380, starReward: 105, completionBonus: 1100, hazardPenalty: 80 },
  hard: { levelCount: LEVEL_TABLE.length, lives: 3, gravity: 1600, jumpVelocity: 940, horizontalSpeed: 300, maxFallDistance: 2600, levelBonus: 500, starReward: 125, completionBonus: 1400, hazardPenalty: 115 },
};

const THEMES: ZikrJumpLevel["theme"][] = ["dawn","garden","courtyard","sky","moon","gold"];

function buildLevel(index: number, difficulty: GameDifficulty): ZikrJumpLevel {
  const meta = getKidsLevelMeta("zikr-jump", difficulty, index);
  const spec = LEVEL_TABLE[Math.max(0, Math.min(LEVEL_TABLE.length - 1, Math.floor(index)))];
  const gap = spec.gap + (difficulty === "hard" ? 14 : difficulty === "easy" ? -10 : 0);
  const shrink = difficulty === "hard" ? 12 : difficulty === "easy" ? -8 : 0;
  const platforms: JumpPlatform[] = [];
  for (let i = 0; i < spec.platforms; i++) {
    const wave = Math.sin((index + 1) * 0.63 + i * 1.14);
    const zig = ((index * 47 + i * 83) % 150) - 75;
    platforms.push({
      x: Math.max(125, Math.min(635, 380 + wave * 215 + zig * 0.35)),
      y: 2180 - i * gap,
      width: i === 0 ? 240 : Math.max(150, spec.width - (i % 3) * 10 - shrink),
    });
  }
  const stars = platforms.slice(1, -1).filter((_, i) => ((i + meta.pattern) % 2 === 0)).map((platform, i) => ({
    x: platform.x + (i % 2 === 0 ? -25 : 25),
    y: platform.y - 58,
  }));
  // Easy keeps its promise of a climb with nothing to fall on: the table's hazard count is the
  // normal one, easy removes them and hard adds one.
  const hazardCount = difficulty === "easy" ? 0 : spec.hazards + (difficulty === "hard" ? 1 : 0);
  const hazards = Array.from({ length: Math.min(hazardCount, Math.max(0, spec.platforms - 2)) }, (_, i) => ({
    platformIndex: 2 + ((i * 3 + index) % Math.max(1, spec.platforms - 3)),
    offset: ((i + index) % 2 === 0 ? 1 : -1) * (18 + ((index + i) % 4) * 12),
  }));
  return {
    id: meta.id,
    titleAr: meta.titleAr,
    subtitleAr: meta.subtitleAr,
    theme: spec.theme,
    platforms,
    stars,
    hazards,
    goalPlatformIndex: platforms.length - 1,
  };
}

const cache = new Map<GameDifficulty, ZikrJumpLevel[]>();
export function getZikrJumpRules(difficulty: GameDifficulty): ZikrJumpRules { return RULES[difficulty]; }
export function getZikrJumpLevels(difficulty: GameDifficulty): ZikrJumpLevel[] {
  const cached = cache.get(difficulty);
  if (cached) return cached;
  const levels = Array.from({ length: LEVEL_TABLE.length }, (_, index) => buildLevel(index, difficulty));
  cache.set(difficulty, levels);
  return levels;
}
export const ZIKR_JUMP_LEVELS = getZikrJumpLevels("normal");
