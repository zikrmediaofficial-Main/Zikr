/**
 * The reference list stored on a content page, with duplicates collapsed.
 *
 * This module is deliberately free of server-only imports: the read side is pure, so the page
 * component and its test can both use it. Everything that needs the request locale stays in
 * the component.
 */
export type ContentReference = {
  title_ar: string;
  source_type: "quran" | "hadith" | "history" | "academic" | "editorial";
  url?: string;
  locator_ar?: string;
  locator?: string;
  note_ar?: string;
};

export function isReference(value: unknown): value is ContentReference {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.title_ar === "string" && typeof item.source_type === "string"
  );
}

export function getContentReferences(metadata: unknown): ContentReference[] {
  if (!metadata || typeof metadata !== "object") return [];
  const references = (metadata as Record<string, unknown>).references;
  if (!Array.isArray(references)) return [];
  const seen = new Set<string>();
  const unique: ContentReference[] = [];
  for (const reference of references.filter(isReference)) {
    const key = [
      reference.url ?? "",
      reference.locator_ar ?? reference.locator ?? "",
      reference.title_ar,
      reference.note_ar ?? "",
    ].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(reference);
  }
  return unique;
}
