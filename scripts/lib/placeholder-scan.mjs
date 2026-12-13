/**
 * Which source files may not carry placeholder text, and what counts as one.
 *
 * The AdSense readiness check greps application source for words that mean "unfinished":
 * lorem ipsum, TODO, FIXME, "coming soon", "under construction", example.com. On 13 December
 * that check failed #325 because a real UI string, "The first lesson is coming soon", sat in
 * the bilingual catalogue. The string was true and the reader was meant to see it.
 *
 * Two things were wrong with one rule doing both jobs. A message catalogue is content, not
 * application source: its values are sentences the reader will read, so a sentence that
 * happens to contain "coming soon" is copy, and forbidding it teaches the next author to
 * write a worse sentence. And a catalogue is exactly where a forgotten placeholder would
 * hide, because nobody reads a catalogue as prose.
 *
 * So the rule splits: application source keeps the full list, and the catalogues get the
 * three tokens that are never legitimate copy in any language we ship - lorem ipsum, TODO,
 * FIXME. A real placeholder still cannot hide in there, and a real sentence is no longer
 * a defect.
 */

/** The full list, for source that renders into a page. */
export const PLACEHOLDER_IN_SOURCE =
  /(?:^|[^a-z0-9_-])(?:lorem ipsum|todo|fixme|coming soon|under construction|example\.com)(?:$|[^a-z0-9_-])/i;

/**
 * The narrower list, for message catalogues: tokens that are never copy.
 * "coming soon" and "under construction" are left out on purpose - both are real states
 * a page may legitimately tell a reader about.
 */
export const PLACEHOLDER_IN_CATALOGUE =
  /(?:^|[^a-z0-9_-])(?:lorem ipsum|todo|fixme)(?:$|[^a-z0-9_-])/i;

/** A bilingual message catalogue: content the reader reads, not source that renders it. */
export function isMessageCatalogue(file) {
  const path = String(file).replace(/\\/g, "/");
  return /(^|\/)src\/lib\/i18n\/messages(\.ts|\/)/.test(path);
}

/**
 * The problem with this file's text, or null.
 * Hyphenated identifiers such as the Lucide icon key "list-todo" stay one token and are
 * not TODO placeholders in either kind of file.
 */
export function placeholderProblem(file, source) {
  const catalogue = isMessageCatalogue(file);
  const pattern = catalogue ? PLACEHOLDER_IN_CATALOGUE : PLACEHOLDER_IN_SOURCE;
  if (!pattern.test(source)) return null;
  return catalogue
    ? `Placeholder text found in a message catalogue: ${file}`
    : `Placeholder/development text found in application code: ${file}`;
}
