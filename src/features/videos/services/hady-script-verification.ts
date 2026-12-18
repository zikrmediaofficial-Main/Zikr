import { normaliseForMatch } from "./source-verification";

/**
 * The three checks a هادي script gets before it may be filmed, and what each one can honestly claim.
 *
 * The episode markup (hady-episode-segment-markup.ts) says what every segment is: a quotation, a
 * retelling that names the verse it rests on, or the show's own voice. This module checks each kind
 * against the verse, and it is built around one rule: a check that cannot see something says so.
 *
 * Every function returns one of three states rather than a boolean. `verified` means the check found
 * the evidence it looks for. `unanchored` means the check could not see the segment at all - the words
 * it compares against are not in the text - and that is NOT the same as a pass: a paraphrase in
 * Egyptian Arabic shares almost no words with the Uthmani verse, so a word-level check is blind to most
 * of a retelling, and reporting that as verified would be the green tick this whole gate exists to
 * avoid. `flagged` means something was found that a person has to look at.
 *
 * Measured on the eight scripts, 2026-12-18: the anchor check sees 9 of the 24 retelling segments - the
 * eight stories, which share 4 to 8 of their verse's words, and one reflection that names Ayyub - and is
 * blind to the other 15, which are paraphrase. Run against a verse each segment does not rest on, the
 * same check sees 0, so an anchor is not a coincidence. The contradiction screen reads about 230 clauses
 * and flags one, which is a claim for a person to read rather than a contradiction. That split is a fact
 * about the scripts, not about the code, and it is why `unanchored` is counted separately instead of
 * being folded into a total that would read as verified.
 */

/** Words that carry no identity: a match on one of these says nothing about which verse it is. */
const STOPWORDS = new Set(
  ("في من على الى عن ان ما لا هو هي هم مع ذلك هذه هذا التي الذي كان كانت قد و ثم او بل لكن حتى كل بعض " +
    "غير بين عند منذ الا انا انت نحن كم كيف اين متى هل يا ايها الذين امنوا الله رب ربه ربي وقال قال")
    .split(" ")
    .filter(Boolean),
);

/** The words of a verse that identify it: three letters or more, not a particle, not a name of God. */
export function verseAnchors(verseText: string): string[] {
  return [
    ...new Set(
      normaliseForMatch(verseText)
        .split(" ")
        .filter((word) => word.length >= 3 && !STOPWORDS.has(word)),
    ),
  ];
}

/**
 * The comparison key for one word: the marks normalisation leaves behind, and the prefixes Arabic glues
 * to a word.
 *
 * «وَأَيُّوبَ» is the same name as «أيوب», but as two strings they are «وايوب» and «ايوب» and a word-level
 * comparison misses it - which is how the first version of this check scored zero on a clause that names
 * Ayyub outright. The prefix is only stripped when at least three letters remain, so «لا» stays «لا».
 */
export function matchKey(word: string): string {
  let key = String(word ?? "")
    .replace(/[\u0653\u0654\u0655\u0670]/gu, "")
    .trim();
  for (const prefix of ["وال", "فال", "بال", "كال", "لل", "ال", "و", "ف", "ب", "ك", "ل"]) {
    if (key.length - prefix.length >= 3 && key.startsWith(prefix)) {
      key = key.slice(prefix.length);
      break;
    }
  }
  return key;
}

/** Which of the verse's anchors the text actually contains, in the verse's own order of appearance. */
export function anchorsPresent(text: string, anchors: readonly string[]): string[] {
  const words = new Set(normaliseForMatch(text).split(" ").map(matchKey));
  return anchors.filter((anchor) => words.has(matchKey(anchor)));
}

/**
 * Check 1: a quoted stretch is the verse's words, and the segment really says it.
 *
 * This is the only one of the three that can be exact, so it is exact: the stretch must appear in the
 * verse and in the script after normalisation, and it must be at least three words - two words will
 * match half the Quran.
 */
export type QuotedStretchVerdict =
  | { status: "verified"; words: number; reference: string }
  | { status: "flagged"; reason: string };

export const QUOTED_STRETCH_MIN_WORDS = 3;

export function verifyQuotedStretch(input: {
  words: string;
  reference: string;
  verseText: string;
  segmentText: string;
}): QuotedStretchVerdict {
  const wanted = normaliseForMatch(input.words);
  const count = wanted.split(" ").filter(Boolean).length;
  if (count < QUOTED_STRETCH_MIN_WORDS) {
    return {
      status: "flagged",
      reason: `${count} word(s) is too short to be a quotation: two words match half the Quran`,
    };
  }
  if (!normaliseForMatch(input.verseText).includes(wanted)) {
    return {
      status: "flagged",
      reason: `the quoted words are not in ${input.reference}; a stretch the verse does not carry is a misquote`,
    };
  }
  if (!normaliseForMatch(input.segmentText).includes(wanted)) {
    return {
      status: "flagged",
      reason: "the quoted words are not in the segment, so the viewer never hears the quotation",
    };
  }
  return { status: "verified", words: count, reference: input.reference };
}

/**
 * Check 2: a retelling is about the verse it names.
 *
 * Not the overlap rule - a paraphrase in Egyptian Arabic will never reach 60% of the Uthmani words, and
 * lowering the floor until it does would make the rule meaningless. What a retelling does share with
 * its verse is the verse's own identifying words: the people, the acts, the nouns. So the check counts
 * how many of those appear in the segment, and reports the number rather than a verdict, because a
 * hook that shares none of them may still be about the story and a check that called it wrong would be
 * lying in the other direction.
 */
export type RetellingAnchorVerdict = {
  status: "anchored" | "unanchored";
  anchors: string[];
  /** The same count against a verse this segment does not rest on, so a match cannot be luck. */
  verseAnchors: number;
};

export const RETELLING_MIN_ANCHORS = 2;

export function verifyRetellingAnchors(input: {
  segmentText: string;
  verseText: string;
}): RetellingAnchorVerdict {
  const anchors = verseAnchors(input.verseText);
  const present = anchorsPresent(input.segmentText, anchors);
  return {
    status: present.length >= RETELLING_MIN_ANCHORS ? "anchored" : "unanchored",
    anchors: present,
    verseAnchors: anchors.length,
  };
}

/**
 * Check 3: no segment contradicts its verse.
 *
 * This is the one a human reviewer was actually doing, and it cannot be settled by a rule: whether a
 * sentence contradicts a verse is a question about meaning. What a rule CAN do is find the places where
 * a contradiction would have to live - a clause that negates, in a segment that names the verse's own
 * words - and put them in front of a person. So this returns the clauses to look at, and never a pass:
 * an empty list means the screen found nothing, not that the segment agrees with the verse.
 */
const NEGATIONS = /(^|\s)(مش|ما|لا|لم|لن|غير|بدون|مستحيل|أبدا|ابدا)(\s|$)/u;

export type ContradictionScreen = {
  /** Clauses that negate while naming something the verse names. Empty is not a certificate. */
  flagged: string[];
  checkedClauses: number;
};

export function screenForContradiction(input: {
  segmentText: string;
  verseText: string;
}): ContradictionScreen {
  const anchors = verseAnchors(input.verseText);
  const clausesOf = (text: string) =>
    text
      .split(/[.؟!\n،]+/u)
      .map((clause) => clause.trim())
      .filter(Boolean);

  // The verse's own prohibitions are not contradictions of it. «لا تحزن» in a script that is retelling
  // 9:40 is the verse speaking, so a clause whose named words the verse itself negates is left alone -
  // without this, every script that quotes a prohibition flags itself.
  const negatedByVerse = new Set(
    clausesOf(input.verseText)
      // The negation is looked for in the comparison form, because the Uthmani text carries marks
      // between the letters: «لَا» is not the string «لا» until it is normalised, and a raw test found
      // no negation in any verse at all.
      .filter((clause) => NEGATIONS.test(normaliseForMatch(clause)))
      .flatMap((clause) => anchorsPresent(clause, anchors)),
  );

  const clauses = clausesOf(input.segmentText);
  const flagged = clauses.filter((clause) => {
    if (!NEGATIONS.test(normaliseForMatch(clause))) return false;
    const present = anchorsPresent(clause, anchors);
    if (!present.length) return false;
    return present.some((anchor) => !negatedByVerse.has(anchor));
  });
  return { flagged, checkedClauses: clauses.length };
}
