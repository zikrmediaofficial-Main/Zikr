/**
 * The two text rules that repair a description already published to YouTube.
 *
 * Measured on 2026-12-20 across the channel's 89 distinct public videos: 24 descriptions carried
 * a labelled affiliate block ("رابط إعلاني خارجي…" + two hashtags + a shortener URL) and 88
 * carried no app download line at all. The block was his own, from before, and he stopped using
 * it; the composition path has not emitted it since early November, so the 24 are a frozen
 * residue rather than live behaviour. This module is the rule that removes it and puts the app
 * line in its place, written once so the repair job and its test cannot drift apart.
 *
 * It is pure and importless on purpose: the job that writes to YouTube imports it, and the test
 * imports it without loading Supabase or a network client.
 *
 * Both rules are idempotent. A body that has already been rewritten comes back unchanged, so a
 * second run of the job touches nothing.
 */

/** The app download route the caption standard requires. */
export const APP_DOWNLOAD_PATH = "/api/download/android";

/**
 * The app line, verbatim as it already stands on MXdt6RoKm20 (published 2026-12-19). Reusing a
 * sentence the channel has already published is what keeps this repair free of new words.
 */
export const APP_DOWNLOAD_SENTENCE_AR =
  "نزّل تطبيق ذِكر لأندرويد من الرابط الرسمي: https://zikrmediaofficial.dpdns.org/api/download/android";

/** The affiliate shortener the block ended with. Its destination was an AliExpress affiliate page. */
export const AFFILIATE_URL = "https://uplcm.com/4/12171895";

const AFFILIATE_LABEL_PREFIX = "رابط إعلاني";
const AFFILIATE_HASHTAGS = ["#رابط_إعلاني", "#عروض_خارجية"];

/** YouTube refuses a description longer than this. */
export const YOUTUBE_DESCRIPTION_MAX = 5000;

export function carriesAppSentence(description: string): boolean {
  return description.includes(APP_DOWNLOAD_PATH);
}

function isAffiliateBlockLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith(AFFILIATE_LABEL_PREFIX)) return true;
  if (trimmed.includes(AFFILIATE_URL)) return true;
  return AFFILIATE_HASHTAGS.some((tag) => trimmed.includes(tag));
}

/**
 * Removes the labelled affiliate block: the disclosure line, its hashtag line and the URL.
 *
 * The block was appended at the end of a caption, but this cuts only the contiguous run that
 * starts at the label, so a body that carries real text after it keeps that text. Nothing else
 * in the description is touched, and the blank lines the cut leaves behind are collapsed.
 */
export function stripAffiliateBlock(description: string): { text: string; removed: boolean } {
  const lines = description.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((line) => {
    const trimmed = line.trim();
    return trimmed.startsWith(AFFILIATE_LABEL_PREFIX) || trimmed.includes(AFFILIATE_URL);
  });
  if (start < 0) return { text: description, removed: false };
  let end = start;
  for (let index = start; index < lines.length; index += 1) {
    if (!isAffiliateBlockLine(lines[index])) break;
    end = index;
  }
  const kept = lines.filter((_, index) => index < start || index > end);
  const text = kept.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
  return { text, removed: true };
}

/** Appends the app line when the body does not already carry the app route. */
export function ensureAppSentence(description: string): string {
  if (carriesAppSentence(description)) return description;
  const base = description.trimEnd();
  return base ? base + "\n\n" + APP_DOWNLOAD_SENTENCE_AR : APP_DOWNLOAD_SENTENCE_AR;
}

export function rewritePublishedDescription(description: string): {
  next: string;
  removedAffiliate: boolean;
  addedApp: boolean;
} {
  const stripped = stripAffiliateBlock(description);
  const next = ensureAppSentence(stripped.text);
  return { next, removedAffiliate: stripped.removed, addedApp: next !== stripped.text };
}

/** Why this rewrite must not be written, or null when it is safe to write. */
export function descriptionRewriteRefusal(next: string): string | null {
  if (!next.trim()) return "the rewrite would leave the description empty";
  if (next.length > YOUTUBE_DESCRIPTION_MAX) {
    return "the rewrite would exceed YouTube's " + YOUTUBE_DESCRIPTION_MAX + "-character description limit";
  }
  return null;
}
