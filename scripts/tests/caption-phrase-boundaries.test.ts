import assert from "node:assert/strict";
import { groupProtectedPhrases, PROTECTED_PHRASES, phraseKey } from "../../src/features/videos/services/caption-phrases";
import { paginateCaptionText } from "../../src/features/videos/services/video-composition";
import { wrapPageLines } from "../../src/features/videos/services/quran-ayah-pages";

// The card that produced the defect: al-Jumu'ah 62:1 with the opening in front of it, exactly as the clip
// proof rendered it on 2026-12-20, where one line ended on ٱلرَّحْمَٰنِ and the next opened with ٱلرَّحِيمِ.
const JUMMAH_1 =
  "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ يُسَبِّحُ لِلَّهِ مَا فِى ٱلسَّمَٰوَٰتِ وَمَا فِى ٱلْأَرْضِ ٱلْمَلِكِ ٱلْقُدُّوسِ ٱلْعَزِيزِ ٱلْحَكِيمِ";

const flat = (value: string) => value.replace(/\\N/gu, " ").replace(/\s+/gu, " ").trim();

/** Rule: no protected phrase is ever cut by a line break. */
function assertNoPhraseCut(text: string, where: string) {
  const lines = text.split("\\N");
  const lineOfWord: number[] = [];
  const words: string[] = [];
  lines.forEach((line, lineIndex) => {
    for (const word of line.trim().split(/\s+/u).filter(Boolean)) {
      words.push(word);
      lineOfWord.push(lineIndex);
    }
  });
  const keys = words.map(phraseKey);
  for (const phrase of PROTECTED_PHRASES) {
    for (let start = 0; start + phrase.length <= keys.length; start += 1) {
      let matches = true;
      for (let offset = 0; offset < phrase.length; offset += 1) {
        if (keys[start + offset] !== phrase[offset]) {
          matches = false;
          break;
        }
      }
      if (!matches) continue;
      const first = lineOfWord[start];
      for (let offset = 1; offset < phrase.length; offset += 1) {
        assert.equal(
          lineOfWord[start + offset],
          first,
          `${where}: the phrase ${phrase.join(" ")} is cut by a line break at ${words.slice(start, start + phrase.length).join(" ")}`
        );
      }
    }
  }
}

// The units the rule builds keep every word, in order, exactly once.
const words = JUMMAH_1.split(/\s+/u);
assert.equal(groupProtectedPhrases(words).join(" "), words.join(" "), "grouping must not change the text");

// Every width a composition can ask for, on both wrappers, keeps every protected phrase whole and keeps
// every character of the card.
for (let width = 12; width <= 44; width += 1) {
  const pages = paginateCaptionText(JUMMAH_1, width, 2);
  assert.equal(flat(pages.join(" ")), flat(JUMMAH_1), `paginateCaptionText lost text at ${width}`);
  for (const page of pages) assertNoPhraseCut(page, `paginateCaptionText width ${width}`);

  const page = wrapPageLines(JUMMAH_1, width);
  assert.equal(flat(page), flat(JUMMAH_1), `wrapPageLines lost text at ${width}`);
  assertNoPhraseCut(page, `wrapPageLines width ${width}`);
}

// The closing pair of the card, which is the second divine name it carries, is also whole at a width that
// would otherwise have split it.
for (const width of [18, 22, 26, 30]) {
  const pages = paginateCaptionText(JUMMAH_1, width, 2);
  const joined = pages.join("\\N");
  assert.ok(!/ٱلْعَزِيزِ\s*\\\\N/u.test(joined.replace(/ٱلْعَزِيزِ\\N/gu, "ٱلْعَزِيزِ\\N")), "the pair stays whole");
  assertNoPhraseCut(joined, `closing pair width ${width}`);
}

console.log("caption-phrase-boundaries: ok");
