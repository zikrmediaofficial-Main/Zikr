/**
 * Pure quality rules for expanding a held article. Kept out of the job so the contract
 * test can exercise them without touching the network.
 */

export type ExpansionInput = {
  title: string;
  content: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

export type Expansion = { title: string; summary: string; content: string };

// 700 words at the measured 6.93 characters per Arabic word in the published corpus is
// 4,850 characters, so the bar that guarantees "700 words or more" is that number, not a
// word count computed after the fact.
export const EXPANSION_LIMITS = { minChars: 4850, maxChars: 7000, minTitle: 8, maxTitle: 90 };

/**
 * What the model is actually asked for. It systematically undershoots the number it is
 * told to hit (measured: 1,758 characters when asked for "1800-3000"; the same shortfall holds higher up), so the prompt band
 * sits above the hard depth bar and the bar stays where the editorial standard is.
 */
export const EXPANSION_TARGET = { minChars: 5600, maxChars: 6800 };

export function wordCount(text: string | null | undefined): number {
  const trimmed = (text ?? "").trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/**
 * Padding guard: a body that repeats a whole paragraph is filler, not depth, even when
 * it clears the character bar.
 */
function hasRepeatedParagraph(content: string): boolean {
  const seen = new Set<string>();
  for (const paragraph of content.split(/\n{2,}|\r?\n/)) {
    const normalized = paragraph.replace(/\s+/g, " ").trim();
    if (normalized.length < 80) continue;
    if (seen.has(normalized)) return true;
    seen.add(normalized);
  }
  return false;
}

const ATTRIBUTION_PATTERN = /(قال\s+الله|قال\s+رسول\s+الله|صلى\s+الله\s+عليه\s+وسلم|روى\s+(?:البخاري|مسلم)|عن\s+النبي)/;

/**
 * The generator's rules, applied to an expansion:
 * - arabic_text: the body must actually be Arabic prose.
 * - bounded_length: deep enough to publish, not an unbounded dump.
 * - no_unattributed_religious_quote: an expansion may keep what the original said, but it
 *   may not introduce a new divine or prophetic attribution of its own.
 * - source_grounded: every reference the original carried is still in the text.
 */
export function checkExpansion(
  original: ExpansionInput,
  expansion: Expansion,
  references: Array<{ url: string }>,
): { ok: true } | { ok: false; reason: string } {
  const content = (expansion.content ?? "").trim();
  const title = (expansion.title ?? "").trim();
  if (title.length < 8 || title.length > 90) return { ok: false, reason: "title_length" };
  if (content.length < EXPANSION_LIMITS.minChars) return { ok: false, reason: "below_depth_bar" };
  if (content.length > EXPANSION_LIMITS.maxChars) return { ok: false, reason: "above_length_cap" };
  const arabic = (content.match(/[\u0600-\u06FF]/g) ?? []).length;
  if (arabic / content.length < 0.55) return { ok: false, reason: "not_arabic" };
  if (hasRepeatedParagraph(content)) return { ok: false, reason: "repetitive_body" };
  const originalText = (original.content ?? "") + "\n" + (original.title ?? "");
  const introduced = (content.match(new RegExp(ATTRIBUTION_PATTERN.source, "g")) ?? []).length;
  const originalAttributions = (originalText.match(new RegExp(ATTRIBUTION_PATTERN.source, "g")) ?? []).length;
  if (introduced > originalAttributions) return { ok: false, reason: "new_religious_attribution" };
  for (const reference of references) {
    if (!content.includes(reference.url)) return { ok: false, reason: "missing_reference:" + reference.url };
  }
  return { ok: true };
}

