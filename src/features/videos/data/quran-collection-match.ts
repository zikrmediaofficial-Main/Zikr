import {
  filmableQuranCollections,
  quranAyahLabel,
  recommendedPick,
  type QuranCollection,
  type QuranCollectionPick,
} from "./curated-quran-collections";

/**
 * من كلمات إلى مجموعة، لا إلى آية.
 *
 * The studio offers twenty-five curated shelves, and until now the operator had to browse four
 * tabs to find the one that fits the moment in front of him. This module takes what he types and
 * names the shelf - never a verse. That line is deliberate and it is the whole safety argument:
 * a wrong shelf is a bad suggestion a person corrects in one tap, while a wrong ayah is Quranic
 * text attached to a promise nobody checked. The verse is still chosen inside the collection from
 * curated picks, and its text still comes from the mushaf at load and at render.
 *
 * Matching is a hand-written keyword list per collection, in MSA and Egyptian, so it works with no
 * network and no model, and so a person can read the list and see why a phrase landed where it did.
 * When the evidence is thin, `isConfidentMatch` is false and the caller shows the nearest few
 * shelves instead of pretending to know.
 */

const DIACRITICS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/gu;

const WORD_WEIGHT = 2;

/**
 * A phrase outweighs a word, and a longer phrase outweighs a shorter one: «مش قادر أنام» is
 * three words of evidence for the night shelf, while «مش قادر» is two words that also belong to
 * exhaustion. Without this, the shorter phrase wins ties it should lose.
 */
function phraseWeight(normalizedKeyword: string): number {
  const words = normalizedKeyword.split(" ").filter(Boolean).length;
  return 2 + Math.max(2, words);
}

/**
 * Drops the article and the conjunction that ride on the front of an Arabic noun, so
 * «والرزق» and «الرزق» and «رزق» are one word. «الله» is left alone: stripping it would
 * turn the name into «له» and match a pronoun.
 */
function stripArticle(word: string): string {
  if (word.startsWith("الله")) return word;
  if (word.length > 4 && /^(وال|بال|كال|فال)/u.test(word)) return word.slice(3);
  if (word.length > 4 && word.startsWith("لل")) return word.slice(2);
  if (word.length > 3 && word.startsWith("ال")) return word.slice(2);
  return word;
}

/** Folds the spelling differences that would otherwise split one word into two. */
export function normalizeArabicForMatch(value: string): string {
  return value
    .normalize("NFKC")
    .replace(DIACRITICS, "")
    .replace(/\u0640/gu, "")
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/[ىئ]/gu, "ي")
    .replace(/ؤ/gu, "و")
    .replace(/ة/gu, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map(stripArticle)
    .join(" ");
}

export type QuranCollectionMatch = {
  collection: QuranCollection;
  score: number;
  /** The collection's own keywords that matched, so the interface can say why. */
  matched: string[];
  /** The pick this collection recommends, when it has one. */
  pick: QuranCollectionPick | null;
};

/**
 * The forms of one typed word worth trying. Arabic glues the conjunction and the verb's
 * hamza onto the front, so «وخايف» and «أسامح» arrive as single words that no plain
 * keyword would ever equal.
 */
function tokenVariants(token: string): string[] {
  const variants = new Set<string>([token]);
  if (token.length > 3 && token.startsWith("و")) variants.add(token.slice(1));
  if (token.length > 4 && token.startsWith("ا")) variants.add(token.slice(1));
  return [...variants];
}

function keywordMatchesToken(variants: readonly string[], keyword: string): boolean {
  for (const variant of variants) {
    if (variant === keyword) return true;
    // A four-letter stem may carry a suffix the person typed: «قلقان» for «قلق». Shorter
    // words must match exactly, because a two-letter stem such as «أم» would otherwise
    // swallow «أمل».
    if (keyword.length >= 4 && variant.length >= 4) {
      if (variant.startsWith(keyword) || keyword.startsWith(variant)) return true;
    }
  }
  return false;
}

/**
 * Ranks the shelves for a typed situation. Returns only collections that matched at
 * least one keyword, best first; an unrelated phrase returns an empty list rather than
 * the least-bad shelf.
 */
export function matchQuranCollections(situation: string, limit = 3): QuranCollectionMatch[] {
  const normalizedText = normalizeArabicForMatch(situation);
  if (!normalizedText) return [];
  const tokens = normalizedText.split(" ").filter(Boolean);
  const variantsByToken = tokens.map((token) => tokenVariants(token));

  const matches: QuranCollectionMatch[] = [];
  for (const collection of filmableQuranCollections()) {
    const matched: string[] = [];
    let score = 0;

    // A phrase is evidence on its own: it is what the person meant, not one word of it.
    for (const keyword of collection.keywords) {
      const normalizedKeyword = normalizeArabicForMatch(keyword);
      if (!normalizedKeyword.includes(" ")) continue;
      if (!normalizedText.includes(normalizedKeyword)) continue;
      matched.push(keyword);
      score += phraseWeight(normalizedKeyword);
    }

    // Each typed word counts once, against the longest keyword it satisfies, so one word
    // cannot be counted twice by two keywords that share a stem.
    for (const variants of variantsByToken) {
      let best: string | null = null;
      for (const keyword of collection.keywords) {
        const normalizedKeyword = normalizeArabicForMatch(keyword);
        if (normalizedKeyword.includes(" ")) continue;
        if (!keywordMatchesToken(variants, normalizedKeyword)) continue;
        const better = best
          ? variants.includes(normalizedKeyword) && !variants.includes(normalizeArabicForMatch(best))
            ? true
            : variants.includes(normalizedKeyword) === variants.includes(normalizeArabicForMatch(best)) &&
              normalizedKeyword.length > normalizeArabicForMatch(best).length
          : true;
        if (better) best = keyword;
      }
      if (!best) continue;
      if (matched.some((entry) => normalizeArabicForMatch(entry) === normalizeArabicForMatch(best as string))) {
        continue;
      }
      matched.push(best);
      score += WORD_WEIGHT;
    }

    if (score === 0) continue;
    matches.push({ collection, score, matched, pick: recommendedPick(collection) ?? null });
  }

  matches.sort((a, b) => b.score - a.score || a.collection.id.localeCompare(b.collection.id));
  return matches.slice(0, Math.max(1, limit));
}

/**
 * True when one shelf is clearly ahead: enough evidence to act on, and far enough ahead of
 * the runner-up that showing it alone is not hiding a better answer. Anything less goes back
 * to the operator as a short list.
 */
export function isConfidentMatch(matches: readonly QuranCollectionMatch[]): boolean {
  const [best, second] = matches;
  if (!best) return false;
  if (best.score < WORD_WEIGHT + WORD_WEIGHT) return false;
  return best.score >= 2 * (second?.score ?? 0);
}

/**
 * The request's title and description, derived from what is already written about the pick.
 *
 * The reason line is the honest seed: it says why this verse answers this moment, it was written
 * by a person, and it is the one sentence in the whole path that a model could otherwise be
 * tempted to invent. Nothing here composes a claim about the verse; it joins the shelf's name,
 * the reference and the curated reason, and the operator can still edit both fields before sending.
 */
export function deriveRequestText(match: QuranCollectionMatch): { title: string; description: string } {
  const { collection, pick } = match;
  const reference = pick ? quranAyahLabel(pick) : collection.title;
  const title = `${collection.title} — ${reference}`.slice(0, 180);
  const reason = pick?.reason?.trim() ?? "";
  const description = [reason, collection.hint].filter(Boolean).join(" ").slice(0, 1000);
  return { title, description };
}
