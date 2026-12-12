/**
 * Section chips on the prophet pages.
 *
 * The chip used to render `section.sectionType` in English mode, which printed the raw
 * catalog key to a reader: "stories", "legacy". A key is not a label. Both languages
 * live here, and every key the catalog can carry needs both, so the English page cannot
 * fall back to the key again.
 */
export const SECTION_TYPE_LABELS: Record<string, string> = {
  story: "القصة",
  stories: "القصة",
  miracles: "المعجزة",
  biography: "السيرة",
  miracle: "المعجزة",
  lesson: "الدروس والعبر",
  teachings: "الدروس والعبر",
  context: "السياق",
  legacy: "ملاحظات ومراجع",
};

export const SECTION_TYPE_LABELS_EN: Record<string, string> = {
  story: "Story",
  stories: "Story",
  miracles: "Miracles",
  biography: "Biography",
  miracle: "Miracle",
  lesson: "Lessons",
  teachings: "Lessons",
  context: "Context",
  legacy: "Notes and references",
};

/** The label for a section type in the reader's language, or null when we have none. */
export function sectionTypeLabel(type: string | null | undefined, english: boolean): string | null {
  if (!type) return null;
  const table = english ? SECTION_TYPE_LABELS_EN : SECTION_TYPE_LABELS;
  return table[type] ?? null;
}
