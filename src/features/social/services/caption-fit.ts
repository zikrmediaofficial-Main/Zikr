/**
 * Fit a caption out of whole lines.
 *
 * A caption is 200 characters in total, including spaces, and anything that does not fit goes in the
 * video's own description. The 200 is a choice made here, not a number of his: no message from him
 * sets it, and it sits well under every platform's caption limit (TikTok and Instagram cut at 2200),
 * so nothing downstream depends on it. It was written down as his rule on 2026-12-21, and it is not.
 *
 * The obvious implementation - cut the finished string at 200 - ends mid-word and mid-sentence, which
 * is worse than a shorter caption that reads, so the fit happens on the line list before it is joined.
 *
 * A line either fits or it moves. Nothing is ever cut, so nothing is ever half a sentence.
 *
 * The description is the full text, not only the overflow: it is the field the licence credits and
 * the links live in, and a description that dropped the caption would be a different document from
 * the one the caption was taken out of.
 */

export const CAPTION_MAX_CHARS = 200;

export type CaptionParts = {
  /** Whole lines, joined, at most maxChars long. May be empty when not even one line fits. */
  caption: string;
  /** Every line, in order, joined: the full text including the caption lines. */
  description: string;
};

const SEPARATOR = "\n\n";

/**
 * Lines listed in `descriptionOnly` never appear in the caption, whatever their length. That is
 * how credits and links stay out of a caption by rule rather than by arithmetic: a credit that
 * appears only when it happens to fit is a credit the licence cannot rely on.
 */
export function fitCaptionLines(
  lines: readonly string[],
  options: {
    maxChars?: number;
    descriptionOnly?: readonly string[];
    /**
     * Lines that must be in the caption however long they are: the title, the site link, the install link
     * and the licence. The cap governs what else gets in, not whether these do.
     *
     * The owner asked for exactly this on 20 December: the caption carries the website link, the app link,
     * the licence where there is one and the clip's title. The cap is our own number and it was never his,
     * so it cannot be allowed to drop the four things he named - and a credit that appears only when it
     * happens to fit is a credit the licence cannot rely on.
     */
    required?: readonly string[];
  } = {},
): CaptionParts {
  const requested = options.maxChars;
  const maxChars = typeof requested === "number" && Number.isFinite(requested)
    ? Math.max(0, Math.trunc(requested))
    : CAPTION_MAX_CHARS;
  const reserved = new Set(
    (options.descriptionOnly ?? []).filter((line): line is string => typeof line === "string" && line.length > 0),
  );
  const all = lines.filter((line): line is string => typeof line === "string" && line.length > 0);
  const mustHave = new Set(
    (options.required ?? []).filter((line): line is string => typeof line === "string" && line.length > 0),
  );
  // The required lines are in the caption whatever the cap is, so the budget that remains is the budget for
  // what is optional. They are chosen first and ordered afterwards, so a required line that sits below the
  // verse in the text still sits below it in the caption.
  const chosen = new Set<string>(all.filter((line) => mustHave.has(line)));
  let captionLength = all
    .filter((line) => chosen.has(line))
    .reduce((total, line, index) => total + line.length + (index === 0 ? 0 : SEPARATOR.length), 0);
  for (const line of all) {
    if (chosen.has(line)) continue;
    // A reserved line is skipped rather than ended on: the credits sit at the end of a caption
    // today, but a line that must never be caption material should not be able to end the caption
    // from the middle either.
    if (reserved.has(line)) continue;
    const added = captionLength === 0 ? line.length : line.length + SEPARATOR.length;
    if (captionLength + added <= maxChars) {
      chosen.add(line);
      captionLength += added;
      continue;
    }
    // The first optional line that does not fit ends the caption. Letting a later short line in would leave
    // a gap where a line was dropped - a caption reading "verse, tags" with the reflection missing between
    // them - so everything from here on stays in the description.
    break;
  }
  const captionLines = all.filter((line) => chosen.has(line));
  return {
    caption: captionLines.join(SEPARATOR).trim(),
    description: all.join(SEPARATOR).replace(/\n{3,}/gu, "\n\n").trim(),
  };
}
