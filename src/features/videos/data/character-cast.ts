/**
 * The drawn cast, as the repository actually holds it.
 *
 * The data is generated: scripts/characters/bake-character-cast.mjs reads the two names, the series
 * and the notes from content/studio/cast-catalogue.json, the block rows from
 * content/studio/character-blocks.json, and the art from each character's directory, then writes
 * character-cast.generated.ts. Nothing about which blocks a character has, or which characters
 * exist, is written down here - a block that lands on disk changes the page at the next generation,
 * and a directory with art and no catalogue entry fails the run instead of quietly going missing.
 *
 * Two rules the data keeps:
 *   - a character with no art has no entry, because a card without a picture is a promise the page
 *     cannot keep. فريق الصف is in the series list with no characters for that reason: its five
 *     children are being drawn and join here when their files land.
 *   - a block marked not_applicable in the manifest is not a gap. فلفل is a cat and does not speak,
 *     so the page counts him against the blocks he is expected to have, four of four.
 *
 * The cards are 480x640 WebP cut by scripts/characters/cutcastcards.py from the first block the
 * canonical order finds present (turnaround, poses, expressions, speech_shapes, blink, head_turn).
 * A character may name its card in the manifest instead: ليل does, because his neutral standing
 * render is the card and his expressions block is a grid of heads, not a figure.
 */

import { GENERATED_CHARACTERS, GENERATED_SERIES } from "./character-cast.generated";

export type CharacterStateKey = "turnaround" | "expressions" | "poses" | "mouths" | "blinkTurn";

/** The five blocks CANON.md counts, in the order it counts them. */
export const CHARACTER_STATE_ORDER: readonly CharacterStateKey[] = [
  "turnaround",
  "expressions",
  "poses",
  "mouths",
  "blinkTurn",
];

export const CHARACTER_STATE_LABELS: Record<CharacterStateKey, { ar: string; en: string }> = {
  turnaround: { ar: "أربع زوايا", en: "Four angles" },
  expressions: { ar: "تعبيرات", en: "Expressions" },
  poses: { ar: "وضعيات", en: "Poses" },
  mouths: { ar: "أشكال بوق", en: "Mouth shapes" },
  blinkTurn: { ar: "رمشة وحركة راس", en: "Blink and head turn" },
};

export type CastSeriesId =
  | "nour-wa-filfil"
  | "seeif-wal-bahr"
  | "hakayat-am-salem"
  | "fareeq-el-saff"
  | "layl"
  | "uncast";

export type CastSeries = {
  id: CastSeriesId;
  nameAr: string;
  nameEn: string;
  kindAr: string;
  kindEn: string;
  descriptionAr: string;
  descriptionEn: string;
  /** A page a reader can open for the series, when one exists. */
  href?: string;
};

export type CastCharacter = {
  slug: string;
  nameAr: string;
  nameEn: string;
  seriesId: CastSeriesId;
  /** Card art, cut from the character's own sheet. */
  card: string;
  /** Which of the five blocks exist on disk for this character. */
  states: readonly CharacterStateKey[];
  /** Blocks the art deliberately does not have. A cat does not speak; that is not a gap. */
  notApplicable?: readonly CharacterStateKey[];
  /** Something the art or the scripts say about the character, when they say anything. */
  noteAr?: string;
  noteEn?: string;
};

export const CAST_SERIES: readonly CastSeries[] = GENERATED_SERIES;
export const CAST_CHARACTERS: readonly CastCharacter[] = GENERATED_CHARACTERS;

export function charactersForSeries(seriesId: CastSeriesId): CastCharacter[] {
  return CAST_CHARACTERS.filter((character) => character.seriesId === seriesId);
}

/** The blocks this character is actually expected to have: the five, less the deliberate absences. */
export function requiredStates(character: Pick<CastCharacter, "notApplicable">): CharacterStateKey[] {
  const absent = character.notApplicable ?? [];
  return CHARACTER_STATE_ORDER.filter((state) => !absent.includes(state));
}

export function isCharacterComplete(character: Pick<CastCharacter, "states" | "notApplicable">): boolean {
  return character.states.length === requiredStates(character).length;
}
