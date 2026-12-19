/**
 * The letter-lab level catalogue: one level per Arabic letter.
 *
 * The unit of a level here is a letter, because a letter is the thing a child either
 * knows or does not. Before this, the target was picked by a seeded index out of the
 * alphabet, so the game had no idea whether a child had met ب before ث, and the four
 * distractors were whatever the seed produced.
 *
 * Each level names the cue that actually distinguishes the letter - the dot, its place,
 * the tail, the loop - and carries four distractors ordered from most confusable to
 * least. Difficulty is a property of the level, not a second copy of it: easy shows the
 * target and its two closest neighbours, normal three, hard all four. That is why this
 * file holds 28 levels and not 28 x 3.
 *
 * The data lives in level-catalog.data.json so that the offline pack and the SQL seed
 * are generated from the same source rather than retyped. Do not edit the values here;
 * edit the JSON and run `node scripts/generate-kids-level-catalog.mjs`.
 */
import catalog from "./level-catalog.data.json";

export type LetterLabLevel = {
  id: string;
  index: number;
  letter: string;
  nameAr: string;
  nameEn: string;
  /** The level's title, as the header shows it: the letter and the cue that tells it apart. */
  titleAr: string;
  titleEn: string;
  cueAr: string;
  cueEn: string;
  objectiveAr: string;
  objectiveEn: string;
  /** The one sentence the level is teaching, written to be read after the round. */
  learningAr: string;
  learningEn: string;
  /** Four letters, most confusable first. */
  distractors: string[];
};

const letterLab = catalog.games.find(game => game.game === "letter-lab");

export const LETTER_LAB_LEVELS = (letterLab?.levels ?? []) as LetterLabLevel[];

export const LETTER_LAB_LEVEL_COUNT = LETTER_LAB_LEVELS.length;

export function getLetterLabLevel(index: number): LetterLabLevel {
  const safe = Math.max(0, Math.min(LETTER_LAB_LEVEL_COUNT - 1, Math.floor(index)));
  return LETTER_LAB_LEVELS[safe];
}

/**
 * The choices a level shows at a given difficulty: the target plus as many of its
 * distractors as the difficulty asks for, closest confusable first, so a harder level
 * is harder because the shapes are closer rather than because the pool is bigger.
 */
export function getLetterLabChoices(index: number, choiceCount: number): string[] {
  const level = getLetterLabLevel(index);
  const wanted = Math.max(2, Math.min(5, Math.floor(choiceCount)));
  return [level.letter, ...level.distractors.slice(0, wanted - 1)];
}
