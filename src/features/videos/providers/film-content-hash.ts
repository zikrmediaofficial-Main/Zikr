import { createHash } from "node:crypto";

/**
 * The film, not the render.
 *
 * videoContentHash includes templateVersion and style, and the template is bound per automation
 * key: bindAutomatedVideoContent picks with a tie-break of stableHash(automationKey|slug|version).
 * So the same words under a different key can bind a different template, which changes
 * templateVersion and style, which changes the hash - and both rows pass
 * video_generation_requests_content_hash_unique. Same film, two hashes, thirteen duplicates on the
 * channel by 20 December 2026.
 *
 * This hash covers what makes two films the same film: the category, the source, the words and the
 * format. Nothing about how it was made. Language is not in it either - the words already differ
 * between languages, so the text carries it, and a field that is not stored on every row cannot be
 * part of a key that has to match a backfilled row.
 */
export function filmContentHash(input: {
  category: string;
  sourceId?: string | null;
  text: string;
  format?: string | null;
}): string {
  const canonical = [
    input.category ?? "",
    (input.sourceId ?? "").trim(),
    (input.text ?? "").trim(),
    (input.format ?? "").trim(),
  ].join("\u001f");
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

/** The same canonical string the hash is taken over, so a SQL backfill can reproduce it exactly. */
export function filmContentCanonical(input: {
  category: string;
  sourceId?: string | null;
  text: string;
  format?: string | null;
}): string {
  return [
    input.category ?? "",
    (input.sourceId ?? "").trim(),
    (input.text ?? "").trim(),
    (input.format ?? "").trim(),
  ].join("\u001f");
}
