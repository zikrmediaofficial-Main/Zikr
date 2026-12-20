/**
 * The phrases a drawn caption line may not break.
 *
 * A line break inside a divine name reads as carelessness on a card that is drawing the Qur'an. A clip
 * rendered on 2026-12-20 ended a line on ٱلرَّحْمَٰنِ and opened the next with ٱلرَّحِيمِ, splitting the
 * basmala across two lines: the wrapper counts characters, so it cannot know the two words are one phrase.
 *
 * This module is the rule. A listed phrase is a single unit to the wrapper: it fits on the line whole or
 * moves to the next line whole, and it is never cut. The table is data rather than a branch, so a phrase
 * found split on a frame is added here once and every path that wraps Arabic text is fixed with it - the
 * caption paginator that draws both films and clips, and the page planner that lays out a verse card.
 */

/** Strip diacritics and Quranic marks and fold letter forms, so spellings compare equal. */
export function phraseKey(value: string): string {
  return value
    // A drawn line break is a space to a reader.
    .replace(/\\N/gu, " ")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\uFEFF\u0640]/gu, "")
    // Alef wasla, alef with hamza above or below, and alef with madda are the same letter to a reader.
    .replace(/[\u0671\u0623\u0625\u0622]/gu, "\u0627")
    .replace(/\u0649/gu, "\u064A")
    .replace(/\u0629/gu, "\u0647")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * Phrases that stay on one line, written the way this mushaf writes them.
 *
 * Longest match wins, so listing both the four-word opening and its closing pair costs nothing: the
 * opening is taken first, and the pair covers the case where only the pair is on the card.
 */
export const PROTECTED_PHRASES: readonly (readonly string[])[] = [
  // The opening. Its last two words are also the first divine-name pair, and splitting them is the
  // defect this table exists for.
  ["بسم", "الله", "الرحمن", "الرحيم"],
  // The divine-name pairs the Qur'an closes its verses with. Each names one thing in two words, and a
  // line break between them cuts the name in half.
  ["الرحمن", "الرحيم"],
  ["العزيز", "الحكيم"],
  ["السميع", "العليم"],
  ["الغفور", "الرحيم"],
  ["العلي", "العظيم"],
  ["السميع", "البصير"],
  ["الكبير", "المتعال"],
  ["اللطيف", "الخبير"],
  ["العزيز", "الغفور"],
  ["التواب", "الرحيم"],
  ["الغفور", "الودود"],
  ["شديد", "العقاب"],
  ["عزيز", "حكيم"],
  ["غفور", "رحيم"],
  ["سميع", "عليم"],
  ["عليم", "حكيم"],
  ["حكيم", "خبير"],
  // Formulas that are one phrase in speech, and appear on the same cards.
  ["لا", "اله", "الا", "الله"],
  ["ان", "شاء", "الله"],
  ["صلى", "الله", "عليه", "وسلم"],
  ["سبحان", "الله", "وبحمده"],
].map((phrase) => phrase.map(phraseKey));

/**
 * Group words into the units a line may break between.
 *
 * A word that starts a protected phrase, together with the words that complete it, becomes one unit joined
 * by single spaces. Everything else stays one word per unit. The words themselves are returned as they were
 * given, so the text a card draws is unchanged - only where the breaks may fall changes.
 */
export function groupProtectedPhrases(words: readonly string[]): string[] {
  const keys = words.map(phraseKey);
  const units: string[] = [];
  let index = 0;
  while (index < words.length) {
    let matched = 0;
    for (const phrase of PROTECTED_PHRASES) {
      if (phrase.length < 2 || phrase.length > words.length - index) continue;
      // Longest wins, and an empty key is a mark-only token, never a word of a phrase.
      if (phrase.length <= matched) continue;
      let fits = true;
      for (let offset = 0; offset < phrase.length; offset += 1) {
        if (keys[index + offset] !== phrase[offset]) {
          fits = false;
          break;
        }
      }
      if (fits) matched = phrase.length;
    }
    if (matched > 0) {
      units.push(words.slice(index, index + matched).join(" "));
      index += matched;
    } else {
      units.push(words[index]);
      index += 1;
    }
  }
  return units;
}
