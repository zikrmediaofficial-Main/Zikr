import assert from "node:assert/strict";
import { PUZZLES } from "../../src/app/(ar)/kids/puzzle/page";

/**
 * The English page is the same five puzzles, so every puzzle carries its English copy, and
 * the copy is written rather than the Arabic reused.
 *
 * The load-bearing assertion here is the last one: the check that decides whether a child
 * solved the puzzle compares the arranged pieces against `answer` by value, so an English
 * answer whose pieces do not match would make the puzzle unsolvable while looking translated.
 */
const ARABIC_TEXT = /[\u0600-\u06FF]/;

assert.ok(PUZZLES.length >= 5, "the puzzle set must keep its five puzzles");

for (const puzzle of PUZZLES) {
  assert.ok(puzzle.titleEn.trim().length > 3, `${puzzle.id} needs an English title`);
  assert.ok(!ARABIC_TEXT.test(puzzle.titleEn), `${puzzle.id} English title still carries Arabic`);
  assert.ok(puzzle.questionEn.trim().length > 10, `${puzzle.id} needs an English question`);
  assert.ok(!ARABIC_TEXT.test(puzzle.questionEn), `${puzzle.id} English question still carries Arabic`);
  assert.ok(puzzle.hintEn.trim().length > 10, `${puzzle.id} needs an English hint`);
  assert.ok(!ARABIC_TEXT.test(puzzle.hintEn), `${puzzle.id} English hint still carries Arabic`);

  for (const piece of puzzle.piecesEn) {
    assert.ok(piece.trim().length > 1, `${puzzle.id} has an empty English piece`);
    assert.ok(!ARABIC_TEXT.test(piece), `${puzzle.id} English piece still carries Arabic: ${piece}`);
  }

  // The answer must be a permutation of the pieces in both languages, or the game is
  // unwinnable in that language.
  const sorted = (values: string[]) => [...values].sort().join("|");
  assert.equal(
    sorted(puzzle.answerEn),
    sorted(puzzle.piecesEn),
    `${puzzle.id}: the English answer is not a permutation of the English pieces`,
  );
  assert.equal(
    sorted(puzzle.answer),
    sorted(puzzle.pieces),
    `${puzzle.id}: the Arabic answer is not a permutation of the Arabic pieces`,
  );
  assert.equal(
    puzzle.piecesEn.length,
    puzzle.pieces.length,
    `${puzzle.id}: the two languages disagree on how many pieces there are`,
  );
}

console.log(`kids puzzle English copy: ok (${PUZZLES.length} puzzles)`);
