/**
 * Relevance gate for what the companion retrieves.
 *
 * Two rules, both mechanical, and neither keeps a vocabulary of its own:
 *
 *  - Kind words never select. A row's label says what kind of thing it is («غزوة من مكتبة
 *    ZIKR»), so every row of that kind carries those words; they cannot tell two rows
 *    apart. Any other word in the question is a subject word and decides whether the row
 *    belongs at all. «بدر» selects a battle row; «غزوة» does not.
 *
 *  - Rows that differ by one title word are alternatives. If two rows of the same kind
 *    have titles that share every word but one, and the question names one of those two
 *    words, only the row carrying the question's word is a candidate. «غزوة بدر الكبرى»
 *    and «غزوة سفوان (بدر الأولى)» are the same slot with different words; a question
 *    that says الكبرى is not answered by الأولى.
 */

import { stripArabicMarks } from '@/lib/search/arabic-marks';

export type RankableSource = {
  title: string;
  excerpt: string;
  reference: string;
  label?: string;
  /** The question's lexemes the library matched against the whole row, not the excerpt. */
  matchedLexemes?: string[];
};

const QUESTION_STOPWORDS = new Set([
  'ما', 'ماذا', 'كيف', 'هل', 'لماذا', 'متى', 'أين', 'من', 'عن', 'في', 'على', 'إلى', 'مع',
  'هذا', 'هذه', 'ذلك', 'تلك', 'الذي', 'التي', 'هناك', 'أنا', 'انا', 'نحن', 'أنت', 'انت',
  'أريد', 'اريد', 'أحتاج', 'احتاج', 'أعرف', 'اعرف', 'أفعل', 'افعل', 'ولكن', 'لكن',
  'أيام', 'ايام', 'اليوم', 'شيء', 'شديد', 'كثير', 'قليل', 'جدا', 'جدًا', 'عندي', 'لدي',
  'ولا', 'وهو', 'وهي', 'أن', 'ان', 'إن', 'اذا', 'إذا', 'قد', 'كان', 'كانت', 'يكون',
  'هو', 'هي', 'هم', 'هن', 'بن', 'لو', 'لم', 'لن', 'ثم', 'أو', 'او', 'بل', 'أي', 'اي', 'وما', 'وقد',
]);

const PREFIXES = /^(ال|و|ف|ب|ل|ك|س)/;

export function questionTokens(value: string): string[] {
  const words = String(value ?? '')
    .normalize('NFKC')
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

  const tokens: string[] = [];
  const push = (token: string) => {
    if (token.length < 2) return;
    if (QUESTION_STOPWORDS.has(token)) return;
    if (!tokens.includes(token)) tokens.push(token);
  };

  for (const word of words) {
    const stripped = word.replace(PREFIXES, '').trim();
    if (QUESTION_STOPWORDS.has(stripped)) continue;
    push(word);
    if (stripped !== word && stripped.length >= 3) push(stripped);
  }

  return tokens;
}

/** One letter-form normalization for both sides of every comparison below. */
export function normalizeArabicForMatch(value: unknown): string {
  return stripArabicMarks(String(value ?? ''))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

function bareForm(token: string): string {
  return normalizeArabicForMatch(token).replace(/^ال/, '');
}

function words(value: unknown): string[] {
  return normalizeArabicForMatch(value)
    .split(/[^\p{L}\p{N}]+/u)
    .map((word) => word.trim())
    .filter((word) => word.length > 0);
}

/**
 * The words that name the row's kind, taken from the row's own label.
 *
 * The label is written by the retriever («غزوة من مكتبة ZIKR», «مقال من مكتبة ZIKR»), and
 * every row of a kind carries it, so those words cannot distinguish one row from another.
 * Nothing here is a hand list: the vocabulary comes from the row.
 */
export function kindVocabulary(source: RankableSource): Set<string> {
  const label = source.label ?? String(source.reference ?? '').split('—')[0] ?? '';
  return new Set(words(label).map(bareForm));
}

function haystack(source: RankableSource): string {
  return normalizeArabicForMatch(
    `${source.title} ${source.label ?? ''} ${source.excerpt} ${source.reference}`,
  );
}

function uniqueBare(tokens: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of tokens) {
    const bare = bareForm(token);
    if (seen.has(bare)) continue;
    seen.add(bare);
    out.push(token);
  }
  return out;
}

/** The question's words that can actually select this row: everything but its kind words. */
export function selectingTokens(source: RankableSource, tokens: string[]): string[] {
  const kind = kindVocabulary(source);
  return uniqueBare(tokens.filter((token) => !kind.has(bareForm(token))));
}

function coverage(hay: string, tokens: string[]): number {
  const seen = new Set<string>();
  for (const token of tokens) {
    const normalized = normalizeArabicForMatch(token);
    if (hay.includes(normalized)) seen.add(normalized);
  }
  return seen.size;
}

export function relevanceScore(source: RankableSource, tokens: string[]): number {
  return coverage(haystack(source), tokens);
}

/** How much of what the question actually asked about this row does the row cover. */
export function subjectScore(source: RankableSource, tokens: string[]): number {
  return coverage(haystack(source), selectingTokens(source, tokens));
}

/**
 * One gate for every source kind: a row belongs only if it covers a word of the question
 * that could have selected it. A row whose every matching word is its own kind label
 * matched nothing.
 */
export function subjectMatch(source: RankableSource, tokens: string[]): boolean {
  if (tokens.length === 0) return false;
  return subjectScore(source, tokens) >= 1;
}

/**
 * The signal that tells a row about the question from a row that only repeats its common
 * words: how often this library uses the word. A word the library uses in a handful of
 * rows names something; a word it uses everywhere names nothing. The number comes from
 * the corpus, not from a list written by hand.
 */
export type LexemeWeight = { lexeme: string; documents: number };

/** A word in at most this many rows of the library is still naming something. */
export const SPECIFIC_WORD_MAX_DOCUMENTS = 40;

function isSpecific(token: string, weights: LexemeWeight[]): boolean {
  const bare = bareForm(token);
  return weights.some(weight => bareForm(weight.lexeme) === bare
    && weight.documents > 0
    && weight.documents <= SPECIFIC_WORD_MAX_DOCUMENTS);
}

/**
 * The gate the companion refuses on. A row belongs only if the question's own subject
 * words reach it in a way this library treats as meaningful: a word the library rarely
 * uses, or the question's words standing together in the row's title. Everything else is
 * a refusal, and a refusal is a correct answer.
 */
export function carriesSubjectOfQuestion(
  source: RankableSource,
  tokens: string[],
  weights: LexemeWeight[],
): boolean {
  const selecting = selectingTokens(source, tokens);
  if (selecting.length === 0) return false;
  // When the library reports the lexemes it matched, the gate reads those: the excerpt is
  // a 1400-character cut made for the model, and a word past the cut is not a word the row
  // lacks. «ما هي الغيبة؟» was dropped that way while the ranking had matched الغيبة
  // against the whole document.
  const matchedLexemes = source.matchedLexemes ?? [];
  const hay = matchedLexemes.length > 0
    ? normalizeArabicForMatch(`${source.title} ${matchedLexemes.join(' ')}`)
    : haystack(source);
  const title = normalizeArabicForMatch(source.title);
  const matched = selecting.filter(token => hay.includes(normalizeArabicForMatch(token)));
  if (matched.length === 0) return false;
  if (matched.some(token => isSpecific(token, weights))) return true;
  // Or the row names the question's word in its own title, which is how the library marks
  // what a row is about. «دعاء الرزق الحلال» answers a question about الرزق even though
  // الرزق is a common word in the library's text.
  if (selecting.some(token => title.includes(normalizeArabicForMatch(token)))) return true;
  return false;
}

/**
 * A verse belongs under a question only when its own opening names the question's subject.
 *
 * The tafsir of 3:140 is commentary on أُحد and mentions بدر at word twenty, so the word test
 * passes it and a reader who asked about بدر meets a verse about another battle before
 * anything else. What a passage is about is what its opening names, so the subject word has
 * to be there, not anywhere in the text.
 */
export function passageOpensOnSubject(
  source: RankableSource,
  tokens: string[],
  weights: LexemeWeight[],
): boolean {
  const specific = tokens.filter(token => isSpecific(token, weights));
  if (specific.length === 0) return true;
  const opening = normalizeArabicForMatch(source.excerpt.split(/\s+/).slice(0, 14).join(' '));
  return specific.some(token => opening.includes(normalizeArabicForMatch(token)));
}

/**
 * Rows that differ by a single title word are alternatives, and the question's own words
 * choose between them. «غزوة بدر الكبرى» and «غزوة سفوان (بدر الأولى)» differ in two
 * words, so the pair rule is applied on the part of the title the question names: when the
 * question carries a word that one title has and the other lacks, and the two titles are
 * otherwise the same length in words with the question's word in the same place, the row
 * without the question's word is not a candidate.
 */
export function dropContradictedAlternatives<T extends RankableSource>(
  sources: T[],
  tokens: string[],
): T[] {
  const asked = new Set(uniqueBare(tokens).map(bareForm));
  const titles = sources.map((source) => words(source.title));
  const dropped = new Set<number>();

  for (let a = 0; a < sources.length; a += 1) {
    for (let b = a + 1; b < sources.length; b += 1) {
      const left = titles[a];
      const right = titles[b];
      if (!left.length || !right.length) continue;
      const differing: Array<[string, string]> = [];
      const limit = Math.max(left.length, right.length);
      for (let i = 0; i < limit; i += 1) {
        const l = left[i] ?? '';
        const r = right[i] ?? '';
        if (l !== r) differing.push([l, r]);
      }
      if (differing.length === 0 || differing.length > 2) continue;
      const leftNamed = differing.some(([l]) => asked.has(bareForm(l)));
      const rightNamed = differing.some(([, r]) => asked.has(bareForm(r)));
      if (leftNamed === rightNamed) continue;
      dropped.add(leftNamed ? b : a);
    }
  }

  return sources.filter((_source, index) => !dropped.has(index));
}

/**
 * Best first: the row covering more of the question's subject words wins, and only then
 * does the row that merely repeats the question's topic words.
 */
export function rankSourcesByQuestion<T extends RankableSource>(question: string, sources: T[]): T[] {
  const tokens = questionTokens(question);
  if (tokens.length === 0) return sources;
  const scored = sources.map((source) => {
    const selecting = selectingTokens(source, tokens);
    return {
      source,
      subject: coverage(haystack(source), selecting),
      selecting: selecting.length,
      total: relevanceScore(source, tokens),
    };
  });
  const best = (a: typeof scored[number], b: typeof scored[number]) =>
    b.subject - a.subject || b.total - a.total;
  const needed = (item: typeof scored[number]) => Math.min(2, item.selecting);
  const strong = scored.filter((item) => item.subject >= needed(item)).sort(best);
  if (strong.length > 0) return strong.map((item) => item.source);
  return scored.filter((item) => item.subject >= 1).sort(best).map((item) => item.source);
}

const WORD_SUFFIXES = ['ها', 'هم', 'هن', 'كم', 'نا', 'ه', 'ك', 'ين', 'ون', 'ات'];
const WORD_PREFIXES = /^(وال|بال|فال|كال|لل|ال|و|ف|ب|ل|ك|س)/;

function wordForms(token: string): string[] {
  const bare = bareForm(token);
  const forms = new Set([bare]);
  for (const suffix of WORD_SUFFIXES) {
    if (bare.endsWith(suffix) && bare.length - suffix.length >= 3) forms.add(bare.slice(0, bare.length - suffix.length));
  }
  for (const form of [...forms]) {
    let current = form;
    for (let i = 0; i < 3; i += 1) {
      const stripped = current.replace(WORD_PREFIXES, '');
      if (stripped === current || stripped.length < 3) break;
      forms.add(stripped);
      current = stripped;
    }
  }
  return [...forms];
}

/**
 * A question the library cannot speak to at all.
 *
 * If a word the question is about never occurs in the library, no row can carry it, and the
 * best row is then only the row that happens to share the question's common words. «فضل
 * صيام يوم عرفة» is that case: the library holds nothing about عرفة, so its صيام and فضل
 * rows are not answers. Refusing is the correct answer.
 */
export function questionAnswerableByLibrary(tokens: string[], weights: LexemeWeight[]): boolean {
  if (tokens.length === 0 || weights.length === 0) return true;
  // The corpus decides, and only the corpus: a question word counts as held when the
  // library has it, or has it under the affixes Arabic puts on it. The bridge is the
  // library's own vocabulary, not a rule of thumb, so «دروسها» is «دروس» (17 rows) and
  // «لتيسير» is «تيسير» (6 rows), while «عرفة» stays absent: nothing in the library is a
  // shorter word that «عرفة» is built on.
  const known = [...new Set(weights
    .filter(weight => weight.documents > 0)
    .flatMap(weight => wordForms(weight.lexeme)))];
  const held = (token: string) => {
    const forms = wordForms(token).filter(form => form.length >= 3);
    return forms.some(form => known.some(word => word === form
      || (word.length >= 4 && form.startsWith(word))
      || (form.length >= 4 && word.startsWith(form))));
  };
  return tokens.every(held);
}
