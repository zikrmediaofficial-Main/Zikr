import { resolveAdhkarEntry, type CuratedVideoSource } from "../data/curated-content";

/**
 * Comparing a narration against the source it claims to narrate.
 *
 * Two things went wrong here on 2026-12-16 and both are fixed in this file rather than at the call
 * site, because the call site is one line inside a thousand-line render function and the next person
 * to write a gate should not have to rediscover either of them.
 *
 * 1. The curated adhkar entries were converted to corpus pointers (#645, #647): their own `text` is
 *    now empty and the dhikr is derived by resolveAdhkarEntry. A gate that compares against
 *    `entry.text` therefore compares against "", and a comparison against "" can only ever reject.
 *    It rejected two rows whose narration matched the corpus character for character.
 *
 * 2. Tashkeel is optional in Arabic and wording is not. Comparing raw strings makes an unvocalised
 *    copy of the same dhikr a mismatch, which is a spelling difference, not a different dhikr.
 */

const INVISIBLE = /[\uFEFF\u200B-\u200D\u200E\u200F\u2060\u2066-\u2069\u202A-\u202E]/g;
const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;

/** NFC, no zero-width characters, no Arabic diacritics, single spaces. Wording is preserved. */
export function comparableSourceText(value: string): string {
  return value
    .normalize("NFC")
    .replace(INVISIBLE, "")
    .replace(ARABIC_MARKS, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The text a narration must match.
 *
 * A source that points at the corpus is resolved through resolveAdhkarEntry, so the comparison target
 * is the dhikr itself. A broken corpus reference throws from there with the phrase it looked for,
 * which is the right failure: a missing reference is not a narration that failed to match, and
 * reporting it as one is how this defect stayed invisible for a day.
 */
export function resolveComparableSourceText(
  source: { text?: string | null; corpus?: unknown } | null | undefined,
): string {
  if (!source) return "";
  const resolved = source.corpus ? resolveAdhkarEntry(source as CuratedVideoSource) : source;
  return String((resolved as { text?: string | null }).text ?? "");
}

/**
 * The same normalisation with the diacritics kept, so a caller can tell "the same words, unvocalised"
 * apart from "the same words, identical". The gate itself does not need this; a report does.
 */
export function comparableSourceTextPreservingMarks(value: string): string {
  return value
    .normalize("NFC")
    .replace(INVISIBLE, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** True only when the narration says the same words as the source. Empty never matches. */
export function narrationMatchesSourceText(narration: string, sourceText: string): boolean {
  const said = comparableSourceText(narration);
  if (!said) return false;
  return said === comparableSourceText(sourceText);
}
