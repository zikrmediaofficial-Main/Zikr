import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/**
 * Verifying a film's text against the corpus it claims to come from.
 *
 * A human reviewer read a script and said yes. Removing the reviewer is only safe if the machine is at
 * least as strict about the one thing a reviewer could actually check: that the words are the words in
 * the source. So the text a film narrates is matched against the published row it names, after the
 * normalisation that makes two spellings of the same Arabic the same words - and a text that matches
 * nothing does not publish.
 *
 * What this does NOT do, and says so on the record rather than in a comment: it verifies quoted text. A
 * retelling between the quotes is not a claim the corpus can settle, so the row records which segments
 * were quote-verified and which are retelling with a declared source. A gate that verifies three
 * quarters of a script and reports "verified" is the same defect as a guard that never runs.
 */

/** The marks that make two spellings of the same Arabic look different. */
const DIACRITICS = /[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/gu;
const ALEF_FORMS = /[\u0622\u0623\u0625\u0671]/gu;
const WHITESPACE = /\s+/gu;
/** Quranic and hadith punctuation that carries no meaning for a match. */
const PUNCTUATION = /[.,;:!?؟،؛«»()\[\]"'`ـ]/gu;

/**
 * The comparison form: no diacritics, no tatweel, alef forms folded, punctuation dropped, whitespace
 * collapsed. Everything that survives this is a letter a reader would pronounce.
 */
export function normaliseForMatch(value: string): string {
  return String(value ?? "")
    .normalize("NFC")
    .replace(DIACRITICS, "")
    .replace(ALEF_FORMS, "\u0627")
    .replace(/[\u0649]/gu, "\u064A")
    .replace(/[\u0629]/gu, "\u0647")
    .replace(PUNCTUATION, " ")
    .replace(WHITESPACE, " ")
    .trim();
}

export type CorpusMatch =
  | { ok: true; id: string; ref: string | null; grade: string | null; exact: boolean }
  | { ok: false; reason: string };

/** The fewest words worth searching on: shorter and the trigram search matches half the corpus. */
const SEARCH_PREFIX_WORDS = 5;

/** A search key that is long enough to use the trigram index and specific enough to be useful. */
export function corpusSearchKey(text: string, words = SEARCH_PREFIX_WORDS): string {
  const normalised = normaliseForMatch(text);
  const parts = normalised.split(" ").filter(Boolean);
  return parts.slice(0, Math.max(3, Math.min(words, parts.length))).join(" ");
}

/**
 * Find the published hadith row a film's text comes from.
 *
 * The search uses the text's own opening words against the trigram index, then compares the WHOLE
 * normalised text - the index narrows the candidates, it does not decide the match. A prefix match that
 * is reported as a match is how a film ships with the right opening and a wrong ending.
 */
export async function verifyHadithAgainstCorpus(text: string): Promise<CorpusMatch> {
  const wanted = normaliseForMatch(text);
  if (wanted.length < 20) {
    return { ok: false, reason: "the text is too short to identify a hadith; a film cannot be verified on a fragment" };
  }
  const key = corpusSearchKey(text);
  const rows = await supabaseServerAdminRequest<Array<{
    id: string;
    text_ar: string;
    ref: string | null;
    grade_ar: string | null;
  }>>(
    "/rest/v1/hadiths?select=id,text_ar,ref,grade_ar" +
      "&published=is.true&grade_ar=not.is.null" +
      "&text_ar=ilike." + encodeURIComponent("*" + key + "*") +
      "&limit=50",
  );
  if (!rows?.length) {
    return { ok: false, reason: `no published hadith carries the opening "${key}"; the text cannot be verified against the corpus` };
  }
  const exact = rows.find((row) => normaliseForMatch(row.text_ar) === wanted);
  if (exact) {
    return { ok: true, id: exact.id, ref: exact.ref, grade: exact.grade_ar, exact: true };
  }
  // A candidate that CONTAINS the text is still a match worth naming, but not an exact one: the film may
  // be narrating a segment of a longer hadith, and that is a fact the record should carry rather than
  // hide behind the word "verified".
  const contained = rows.find((row) => normaliseForMatch(row.text_ar).includes(wanted));
  if (contained) {
    return { ok: true, id: contained.id, ref: contained.ref, grade: contained.grade_ar, exact: false };
  }
  return {
    ok: false,
    reason:
      `the corpus has ${rows.length} hadith(s) with that opening and none of them is this text; ` +
      `the nearest differs after normalisation, so the film would narrate words no published row carries`,
  };
}

/** What the record says about a segment: quoted text is verified, a retelling is declared. */
export type SegmentVerification =
  | { kind: "quoted"; verified: true; corpusId: string; ref: string | null }
  | { kind: "retelling"; verified: false; sourceId: string };

/**
 * The verdict for a whole episode: every segment accounted for, and the row says which are which.
 *
 * A segment that is neither quoted-and-verified nor retelling-with-a-source refuses the episode. That is
 * the shape a reviewer's silence used to fill, and it is the one thing this gate will not let through.
 */
export function summariseSegmentVerification(segments: SegmentVerification[]): {
  ok: boolean;
  quoted: number;
  retelling: number;
  reason?: string;
} {
  const quoted = segments.filter((segment) => segment.kind === "quoted" && segment.verified).length;
  const retelling = segments.filter((segment) => segment.kind === "retelling" && Boolean(segment.sourceId)).length;
  const resting = segments.filter((segment) =>
    segment.kind === "quoted" ? !segment.verified : !segment.sourceId,
  ).length;
  if (resting > 0) {
    return {
      ok: false,
      quoted,
      retelling,
      reason: `${resting} of ${segments.length} segment(s) rest on nothing: not quoted from a verified row and not declared as retelling with a source`,
    };
  }
  return { ok: true, quoted, retelling };
}

/** How much of a text the source actually contains, as a word overlap - a diagnosis, not a verdict. */
export function sourceOverlap(text: string, source: string): number {
  const words = new Set(normaliseForMatch(text).split(" ").filter(Boolean));
  const sourceWords = new Set(normaliseForMatch(source).split(" ").filter(Boolean));
  if (!words.size) return 0;
  let shared = 0;
  for (const word of words) if (sourceWords.has(word)) shared += 1;
  return shared / words.size;
}

export type NarrationVerdict =
  | { ok: true; sourceLabel: string; overlap: number }
  | { ok: false; reason: string };

/**
 * The narration has to BE the content, not a note about it.
 *
 * On 2026-12-18 a prophet-story film published with our own production brief read aloud: «قصه موسى عليه
 * السلام تمتد في القران عبر مشاهد متتابعه... يصلح ان سلوثيديو وثائقي يفرق بين ما ورد في القران وما يروى
 * في القصص الشعبيه». The description was clean, so the defect was the narration field itself, and eleven
 * rows across the adhkar and story pools were seeded the same way.
 *
 * The rule is positive rather than a blocklist: a keyword check is defeated by Tuesday («يصلح أن» becomes
 * «ينبغي أن»), so the text must overlap the source it names. The refusal names the source and the overlap,
 * because «this text is 12% of the source it cites» is a diagnosis and «invalid text» is a verdict.
 */
export const NARRATION_MIN_SOURCE_OVERLAP = 0.6;

export function verifyNarrationAgainstSources(
  text: string,
  sources: Array<{ label: string; text: string }>,
): NarrationVerdict {
  const usable = sources.filter((source) => normaliseForMatch(source.text).length > 0);
  if (!usable.length) {
    return { ok: false, reason: "the row names no source with text to compare against, so its narration cannot be shown to come from one" };
  }
  const scored = usable
    .map((source) => ({ label: source.label, overlap: sourceOverlap(text, source.text) }))
    .sort((a, b) => b.overlap - a.overlap);
  const best = scored[0]!;
  if (best.overlap >= NARRATION_MIN_SOURCE_OVERLAP) return { ok: true, sourceLabel: best.label, overlap: best.overlap };
  return {
    ok: false,
    reason:
      `the narration matches none of the sources the row names: closest is «${best.label}» at ` +
      `${(best.overlap * 100).toFixed(0)}% word overlap (needs ${(NARRATION_MIN_SOURCE_OVERLAP * 100).toFixed(0)}%). ` +
      `A text that describes the film rather than being its content reads like a brief and sounds like one out loud.`,
  };
}
