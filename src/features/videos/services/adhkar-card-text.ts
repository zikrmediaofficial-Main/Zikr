/**
 * Card text for an adhkar video is the dhikr itself.
 *
 * The mark gate cannot help here. It measures whether the caption band's marks are drawn where
 * the reference frame says they are, and it has nothing to say about whether the words are the
 * dhikr or a note to ourselves about the video. Passing it and shipping a brief are compatible,
 * which is exactly what happened on 15 Dec 2026: two adhkar renders passed the gate and drew
 * "يقدم الفيديو العبارة مع عدد التكرار..." on the card, cut off mid-sentence.
 *
 * So this is the other half of the check, and it runs before a request is seeded and again
 * before the card is drawn. It is deliberately blunt: it looks for the shapes a sentence takes
 * when it is talking about the video rather than being the content, and it refuses rather than
 * trimming, because a request that fails is recoverable and a card with a brief on it is a
 * video that goes out.
 */

export type AdhkarCardTextProblem = {
  /** A short machine-readable reason, for tests and for the log line. */
  code: "refers_to_video" | "instruction_to_producer" | "unterminated_sentence" | "empty";
  /** The phrase that triggered it, quoted so the log names what it saw. */
  match: string;
};

/** Third-person forms that only appear when a sentence is describing the video to someone. */
const REFERS_TO_VIDEO = [
  // Bare «فيديو», not only «الفيديو». The template's own boilerplate opens with «فيديو آلي لذكر مأثور...»
  // and the definite-article patterns below did not match it, so the one string this guard exists for
  // passed it: on 2026-12-19 JuOV5ssu4KA went public narrating exactly that line. A dhikr does not
  // contain the word for a video at all, so the bare form is the right test.
  /فيديو/,
  /آلي/,
  /لذكر\s+مأثور/,
  /مع\s+المصدر\s+والدرجة/,
  /المكتبة\s+الرقمية/,
  /الفيديو/,
  /المقطع/,
  /هذا الفيديو/,
  /يقدم\s+الفيديو/,
  /يذكر\s+الفيديو/,
  /يعرض\s+الفيديو/,
  /يمكن\s+عرضه/,
  /يمكن\s+تحويل/,
  /يصلح\s+لفيديو/,
  /يصلح\s+النص/,
  /تصلح\s+المادة/,
  /ينبغي\s+في\s+الفيديو/,
  /الأفضل\s+إبقاء\s+الفيديو/,
];

/** Words that turn the card into an instruction addressed to whoever makes the video. */
const INSTRUCTION_TO_PRODUCER = [
  /مع\s+تجنب/,
  /دون\s+إضافة/,
  /لا\s+ينبغي/,
  /يجب\s+عرض/,
  /كل\s+بطاقة\s+في/,
  /هذه\s+القاعدة/,
];

/** Sentence endings an Arabic card can legitimately stop on. */
const TERMINAL = /[.؟!،:»)]\s*$/;

/**
 * A dhikr is often a bare phrase with no full stop ("سُبْحَانَ اللَّهِ وَبِحَمْدِهِ"), so a missing
 * stop alone is not evidence of a truncated sentence. What is evidence is a sentence that ended
 * and then another that did not: an internal terminal mark with text after it. A long run with no
 * stop at all is the other shape, an editorial paragraph rather than a phrase.
 */
const INTERNAL_TERMINAL = /[.؟!].+\S/;
const PARAGRAPH_LENGTH = 160;

/**
 * Find what is wrong with a candidate card text, or return null when it is the content.
 *
 * A dhikr is short, ends on a full stop, and never mentions the video. Anything that fails one
 * of those three is not a dhikr and must not be drawn as one.
 */
export function findAdhkarCardTextProblem(text: string): AdhkarCardTextProblem | null {
  const trimmed = (text ?? "").trim();
  if (!trimmed) return { code: "empty", match: "" };

  for (const pattern of REFERS_TO_VIDEO) {
    const match = trimmed.match(pattern);
    if (match) return { code: "refers_to_video", match: match[0] };
  }
  for (const pattern of INSTRUCTION_TO_PRODUCER) {
    const match = trimmed.match(pattern);
    if (match) return { code: "instruction_to_producer", match: match[0] };
  }
  if (!TERMINAL.test(trimmed)) {
    const stoppedMidway = INTERNAL_TERMINAL.test(trimmed);
    if (stoppedMidway || trimmed.length > PARAGRAPH_LENGTH) {
      return { code: "unterminated_sentence", match: trimmed.slice(-24) };
    }
  }
  return null;
}

/**
 * Throwing form, used wherever a request is about to become a render.
 *
 * The message names the request so a failure in the worker log points at the row that caused it
 * instead of at the guard.
 */
export function assertAdhkarCardText(text: string, context: string): void {
  const problem = findAdhkarCardTextProblem(text);
  if (!problem) return;
  throw new Error(
    "adhkar card text: " + context + " would draw text that is not the dhikr (" + problem.code +
      ", matched \"" + problem.match + "\"). The card carries the dhikr itself and its reference; " +
      "a sentence about what the video does belongs in the request notes, never on the card. " +
      "Fix the source text or fail the request.",
  );
}

/** Arabic-Indic digits, because the rest of the card typography is Arabic. */
function arabicDigits(value: number): string {
  const digits = "٠١٢٣٤٥٦٧٨٩";
  return String(value).replace(/[0-9]/g, (d) => digits[Number(d)]);
}

/**
 * What the card carries under the dhikr: the repetition count and the reference.
 *
 * The headline is the dhikr. Before this the card repeated the same sentence underneath it, which
 * spent the middle of the video saying what the top had already said. The two things an adhkar
 * card can give a reader that the headline cannot are how many times, and where it comes from.
 *
 * A count of one is not printed: "once" is what saying it once already means, and inventing a
 * number for a dhikr whose reference records none would be worse than leaving it out.
 */
export function adhkarCardCaption(input: { count?: number | null; reference?: string | null }): string {
  const reference = String(input.reference ?? "").trim();
  const count = Number(input.count ?? 0);
  const counted = Number.isFinite(count) && count > 1 ? arabicDigits(Math.trunc(count)) + " مرات" : "";
  if (counted && reference) return counted + " — " + reference;
  if (counted) return counted;
  return reference;
}
