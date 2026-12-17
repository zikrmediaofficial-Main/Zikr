/**
 * The matn, out of a hadith whose text begins with its chain of narration.
 *
 * A hadith row in the corpus is the whole report: "حدثنا حسن بن موسى وحسين بن محمد قالا حدثنا شيبان عن
 * يحيى عن أبي سلمة عن أبي هريرة أن عمر بن الخطاب...". The card draws that text, so the film opens on a
 * chain of narrators before it reaches the hadith itself - measured 2026-12-17 on the published film
 * 5687e9e2, whose first page reads «حدثنا حسن بن موسى وحسين بن محمد قالا حدثنا شيبان عن يحيى عن أبي سلمة
 * عن أبي هريرة» and only pages on to the matn later.
 *
 * This strips the chain from what the card draws. It never touches the row: the corpus keeps the full
 * report, isnad included.
 *
 * Conservative on purpose. A wrong strip - half a chain left on the card, or the opening of the story
 * deleted - is worse than an isnad on a card, so the function declines unless it can see the boundary:
 *
 *   1. the text must open with a chain formula (حدثنا / أخبرنا / عن ...);
 *   2. a known Companion's name must appear in the chain, followed by a connector (قال / أن / يقول /
 *      سمعت / عن);
 *   3. what follows that connector must not be another Companion's name and must not be another chain
 *      token - otherwise the report is still inside the chain, or the "matn" is a story that begins with
 *      a Companion's own name;
 *   4. the boundary must fall in the first 70% of the text, and what remains must be at least 25
 *      characters long.
 *
 * Anything else comes back unchanged, with `stripped: false`, so the caller can log the decline.
 */

/** Companions whose name ends the chain in the collections this corpus draws on. */
const COMPANIONS = [
  "أبو هريرة", "أبي هريرة", "أبا هريرة",
  "ابن عباس", "عبد الله بن عباس",
  "ابن عمر", "عبد الله بن عمر",
  "عائشة", "أنس", "أنس بن مالك", "جابر", "جابر بن سمرة", "جابر بن عبد الله",
  "أبو سعيد", "أبي سعيد", "أبو سعيد الخدري",
  "علي", "عمر", "عمر بن الخطاب", "أبو بكر", "عثمان", "معاذ", "معاذ بن جبل",
  "أبو ذر", "حذيفة", "البراء", "زيد بن ثابت", "ابن مسعود", "عبد الله بن مسعود",
  "أبو موسى", "أبو الدرداء", "أبو أمامة", "سلمان", "بلال", "عمار", "حذيفة بن اليمان",
  "عبد الله بن عمرو", "أبو بكرة", "عقبة بن عامر", "أم سلمة", "حفصة", "أسماء",
  "جرير", "جرير بن عبد الله", "قيس", "سمرة", "العباس", "أسامة", "زيد بن حارثة",
];

/** The connector that ends the chain and hands over to the matn. */
const CONNECTORS = ["قال", "أن", "يقول", "سمعت", "عن", "قالت", "أنه", "أنها"];

/** Tokens that mean the text is still inside the chain. */
const CHAIN_TOKENS = ["حدثنا", "حدثني", "حدثناه", "أخبرنا", "أخبرني", "أخبرناه", "عن", "ابن", "أبي", "بن", "قال", "قالا", "قالت"];

/** Formulas a chain can open with. */
const OPENERS = ["حدثنا", "حدثني", "حدثناه", "أخبرنا", "أخبرني", "أخبرناه", "وحدثنا", "وحدثني", "وحدثناه", "وأخبرنا", "وأخبرني", "وأخبرناه", "عن"];

const MIN_MATN_LENGTH = 25;
const MAX_BOUNDARY_SHARE = 0.7;

/**
 * Diacritics, the tatweel, and the invisible formatting characters the collections put around
 * names (RLM/LRM, word joiner, Arabic letter mark, non-breaking space). They are removed for
 * matching while the original text is sliced, so the card keeps the marks it had.
 */
const MARKS = /[\u064B-\u0652\u0670\u0640\u200B-\u200F\u061C\u00A0\uFEFF]/gu;

function plainWithMap(text: string): { plain: string; map: number[] } {
  let plain = "";
  const map: number[] = [];
  let index = 0;
  for (const char of text) {
    if (!MARKS.test(char)) {
      plain += char;
      map.push(index);
    }
    MARKS.lastIndex = 0;
    index += char.length;
  }
  return { plain, map };
}

function words(value: string): string[] {
  return value.trim().split(/\s+/).filter(Boolean);
}

/**
 * Whether a hadith text opens with a chain of narration.
 *
 * The picker uses this to prefer rows whose text is already the matn: 96.6% of the eligible corpus
 * does not begin with a chain, while 44 of the 53 rows the newest-200 window offered on 2026-12-17
 * did. The defect was in the selection, not in the text.
 */
export function hadithTextOpensWithChain(textAr: string): boolean {
  const { plain } = plainWithMap(String(textAr ?? "").trim());
  const opening = words(plain);
  const openerIndex = opening[0] === "و" ? 1 : 0;
  return OPENERS.includes(opening[openerIndex] ?? "");
}

/**
 * The text a hadith card draws: the matn when the boundary is visible, the whole text when it is not.
 *
 * A decline is logged rather than hidden, because a card that still opens on a chain is a defect
 * somebody should be able to see in the run log.
 */
export function hadithCardText(text: string, label: string): string {
  const result = stripIsnadFromHadithText(text);
  if (!result.stripped) {
    console.info("[template-video] Hadith card keeps its isnad (no confident boundary):", label, result.reason);
  }
  return result.text;
}

export type MatnResult = {
  text: string;
  stripped: boolean;
  /** Why it declined, for the log line. Empty when it stripped. */
  reason: string;
};

export function stripIsnadFromHadithText(textAr: string): MatnResult {
  const original = String(textAr ?? "");
  const trimmed = original.trim();
  if (!trimmed) return { text: original, stripped: false, reason: "empty" };

  const { plain, map } = plainWithMap(trimmed);
  // "و حدثنا" and "وحدثنا" are the same opener; the corpus writes it both ways.
  if (!hadithTextOpensWithChain(trimmed)) return { text: original, stripped: false, reason: "no chain opener" };

  for (const companion of COMPANIONS) {
    let from = 0;
    for (;;) {
      const at = plain.indexOf(companion, from);
      if (at < 0) break;
      from = at + companion.length;
      const after = plain.slice(at + companion.length);
      // "رضي الله عنه" and the blessings sit between the name and its connector.
      const honour = after.match(/^\s*(?:رضي\s+الله\s+عنه(?:ما)?|رحمه\s+الله|عليه\s+السلام)\s*/u);
      const cleaned = honour ? after.slice(honour[0].length) : after;
      const connector = CONNECTORS.find((candidate) => new RegExp(`^\\s*${candidate}\\s+`, "u").test(cleaned));
      if (!connector) continue;
      const rest = cleaned.replace(new RegExp(`^\\s*${connector}\\s+`, "u"), "");
      const restWords = words(rest);
      const nextWord = restWords[0] ?? "";
      if (!nextWord) continue;
      // Still inside the chain: another narrator, another link, another "قال" that is not
      // followed by the Prophet's name.
      if (CHAIN_TOKENS.includes(nextWord)) {
        const afterNext = restWords[1] ?? "";
        const prophet = nextWord === "قال" && /^(?:رسول|النبي|النبيّ|النبي)$/u.test(afterNext);
        if (!prophet) continue;
      }
      // A story that opens with another Companion's name is not a chain ending here.
      if (COMPANIONS.some((name) => rest.startsWith(name))) continue;

      let boundaryPlain = plain.length - cleaned.length;
      // "قال قال رسول الله" is one handover written twice; keep the second.
      const doubled = plain.slice(boundaryPlain).match(/^\s*قال\s+قال\s+/u);
      if (doubled) boundaryPlain += doubled[0].lastIndexOf("قال");
      if (boundaryPlain > plain.length * MAX_BOUNDARY_SHARE) continue;
      if (rest.trim().length < MIN_MATN_LENGTH) continue;

      const cut = map[boundaryPlain] ?? 0;
      // The connector stays with the matn: "قال رسول الله صلى الله عليه وسلم ..." and
      // "أن النبي صلى الله عليه وسلم ..." read as the report; "رسول الله ..." alone does not.
      const matn = trimmed.slice(cut).trim();
      if (matn.length < MIN_MATN_LENGTH) continue;
      if (OPENERS.includes(words(plainWithMap(matn).plain)[0] ?? "")) continue;
      return { text: matn, stripped: true, reason: "" };
    }
  }
  return { text: original, stripped: false, reason: "no confident boundary" };
}
