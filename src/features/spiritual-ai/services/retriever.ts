import "server-only";
import { stripArabicMarks } from '@/lib/search/arabic-marks';

import { supabaseServerContentRequest } from '@/lib/supabase/server';
import { questionTokens, dropContradictedAlternatives, carriesSubjectOfQuestion, questionAnswerableByLibrary, passageOpensOnSubject } from './relevance';
import type { LexemeWeight } from './relevance';
import { questionLexemeWeights, searchLibrary } from './library-search';
import { detectComfortState } from './comfort';
import { getSurahName } from '@/features/quran/utils/surah-names';

export type SpiritualSourceKind =
  | 'quran'
  | 'hadith'
  | 'dua'
  | 'article'
  | 'prophet'
  | 'battle'
  | 'conquest'
  | 'companion'
  | 'kids'
  | 'site';

export type SpiritualSource = {
  kind: SpiritualSourceKind;
  label: string;
  title: string;
  reference: string;
  excerpt: string;
  url?: string;
  sourceUrl?: string;
  authority: 'primary' | 'site' | 'fallback';
  /** Hand-checked for one of the six states: shown as evidence even without word overlap. */
  curated?: boolean;
  /** The question's lexemes the library matched against the whole row, not the excerpt. */
  matchedLexemes?: string[];
};

const MAX_QUERY_LENGTH = 96;
const MAX_EXCERPT_LENGTH = 1400;
const MAX_SOURCES = 14;

const SEARCH_STOPWORDS = new Set([
  'ما', 'ماذا', 'كيف', 'هل', 'لماذا', 'متى', 'أين', 'من', 'عن', 'في', 'على', 'إلى', 'مع',
  'هذا', 'هذه', 'ذلك', 'تلك', 'الذي', 'التي', 'انا', 'أنا', 'أريد', 'اريد', 'أحتاج', 'احتاج',
  'قصة', 'حكم', 'الإسلام', 'الاسلام', 'إسلام', 'اسلام', 'الله', 'نبي', 'النبي', 'غزوة', 'غزوات',
  'حدث', 'أحداث', 'معلومة', 'معلومات', 'اشعر', 'أشعر', 'لدي', 'عندي', 'هل', 'فيه', 'عليه',
]);

function cleanQuery(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
}

function normalizeArabicToken(token: string): string {
  return token
    .replace(/^(?:و|ف|ب|ك|ل)(?=ال)/u, '')
    .replace(/^(?:و|ف|ب|ك|ل)(?=.{3,})/u, '');
}

const PRIORITY_SEARCH_TERMS = [
  'الربا', 'ربا', 'الفائدة', 'فوائد', 'الصلاة', 'الزكاة', 'الصيام', 'الحج',
  'الطلاق', 'الميراث', 'النكاح', 'الزواج', 'الوضوء', 'الغسل', 'الحجاب',
  'التوبة', 'الاستغفار', 'الدعاء', 'الأذكار', 'الحديث', 'السنة', 'التفسير',
  'يوسف', 'موسى', 'إبراهيم', 'محمد', 'بدر', 'أحد', 'الهجرة', 'الصحابة',
];

export function deriveSpiritualSearchTerm(value: string): string {
  const normalized = cleanQuery(value);
  // One tokenizer for the question, shared with the gates that score the results. This
  // used to strip prefixes on its own and throw away anything under three letters, so
  // «بدر» left as «در» and vanished: a question about بدر was searched for «دروسها».
  const tokens = questionTokens(value);
  const priorityToken = tokens.find(token =>
    PRIORITY_SEARCH_TERMS.some(priority => token.includes(priority) || priority.includes(token)),
  );
  // A word carrying an attached conjunction or preposition («والنميمة», «بالحزن») is the
  // same word as its bare form for searching, and «*والنميمة*» matches nothing a hadith
  // says. Prefer the bare form when picking the fallback term.
  const bare = tokens.filter(token => !/^(و|ف|بال|كال|لل|ول|فل)/u.test(token));
  const longest = [...(bare.length > 0 ? bare : tokens)].sort((a, b) => b.length - a.length)[0];
  return (priorityToken ?? longest ?? normalized).slice(0, MAX_QUERY_LENGTH);
}

function searchTerm(value: string): string {
  return deriveSpiritualSearchTerm(value);
}

function likeFilter(fields: string[], value: string): string {
  const term = cleanQuery(value);
  return encodeURIComponent(`(${fields.map(field => `${field}.ilike.*${term}*`).join(',')})`);
}

/** The same filter, widened to the question's own content words instead of one term. */
function likeFilterMulti(fields: string[], value: string): string {
  const terms = questionTokens(value).slice(0, 3);
  if (terms.length === 0) return likeFilter(fields, value);
  const clauses = fields.flatMap(field => terms.map(term => `${field}.ilike.*${term}*`));
  return encodeURIComponent(`(${clauses.join(',')})`);
}

function excerpt(value: unknown): string {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_EXCERPT_LENGTH);
}

function sourceFromRow(
  kind: SpiritualSourceKind,
  label: string,
  row: Record<string, unknown>,
  titleKeys: string[],
  reference: string,
  contentKeys: string[],
  url?: string,
  authority: SpiritualSource["authority"] = kind === "quran" || kind === "hadith" ? "primary" : "site",
): SpiritualSource | null {
  const title = titleKeys.map(key => row[key]).find(value => String(value ?? '').trim()) as string | undefined;
  const content = contentKeys.map(key => row[key]).find(value => String(value ?? '').trim());
  const text = excerpt(content ?? title);
  if (!text) return null;
  return {
    kind,
    label,
    title: String(title ?? label),
    reference,
    excerpt: text,
    url,
    sourceUrl: typeof row.source_url === 'string' ? row.source_url : undefined,
    authority,
  };
}

async function queryRows(
  path: string,
  kind: SpiritualSourceKind,
  label: string,
  titleKeys: string[],
  referenceKey: string | ((row: Record<string, unknown>) => string),
  contentKeys: string[],
  urlBuilder?: (row: Record<string, unknown>) => string | undefined,
  authority: SpiritualSource["authority"] = kind === "quran" || kind === "hadith" ? "primary" : "site",
): Promise<SpiritualSource[]> {
  try {
    const rows = await supabaseServerContentRequest<Record<string, unknown>[]>(path);
    return rows
      .map(row => sourceFromRow(
        kind,
        label,
        row,
        titleKeys,
        `${label} — ${typeof referenceKey === 'function' ? referenceKey(row) : String(row[referenceKey] ?? row.id ?? '')}`,
        contentKeys,
        urlBuilder?.(row),
        authority,
      ))
      .filter((item): item is SpiritualSource => item !== null);
  } catch (error) {
    console.warn(`[spiritual-retriever] source unavailable: ${label}`, error instanceof Error ? error.message : error);
    return [];
  }
}

export function deriveQuranSearchVariants(term: string): string[] {
  const variants = new Set([term]);
  const aliases: Record<string, string[]> = {
    'الربا': ['ٱلرِّب'],
    'الفائدة': ['ٱلرِّب'],
    'الصلاة': ['ٱلصَّل'],
    'الزكاة': ['ٱلزَّك'],
    'الصيام': ['ٱلصِّي'],
    'الحج': ['ٱلْحَج'],
    'التوبة': ['تُوب'],
  };
  for (const alias of aliases[term] ?? []) variants.add(alias);
  return [...variants];
}

async function retrieveLocalQuran(query: string): Promise<SpiritualSource[]> {
  const term = cleanQuery(query);
  if (!term) return [];

  const rows = (await Promise.all(deriveQuranSearchVariants(term).map(async variant => {
    try {
      return await supabaseServerContentRequest<Record<string, unknown>[]>(
        `/rest/v1/quran_ayahs?select=surah_id,ayah_number,text_ar,text_uthmani&text_ar=ilike.*${encodeURIComponent(variant)}*&limit=5`,
      );
    } catch {
      return [];
    }
  }))).flat();

  return rows
    .map(row => sourceFromRow(
      'quran',
      'آية قرآنية من مكتبة ZIKR',
      row,
      ['text_ar'],
      `سورة رقم ${String(row.surah_id ?? 'غير محدد')}، آية ${String(row.ayah_number ?? '')}`,
      ['text_uthmani', 'text_ar'],
    ))
    .filter((item): item is SpiritualSource => item !== null);
}

/**
 * One content word as a prefix term, with the Uthmani alif variant and the attached
 * conjunction and preposition forms matched too.
 *
 * «بدر» does not match «ولقد نصركم الله ببدر» as a prefix, because the verse carries the
 * word with a ب attached: the plain prefix query returned no ayah at all for a بدر
 * question, so 3:123 never entered the pool and the verse block stayed empty for the one
 * battle the Quran names. The question tokenizer already strips و/ف/ب/ك/ل as prefixes
 * when it reads a question, so the search reads them the same way on the other side.
 */
const ATTACHED_PREFIXES = ['و', 'ف', 'ب', 'ك', 'ل'];

function arabicTermQuery(term: string): string {
  const variants = new Set([term]);
  const stripped = term.replace(/(?!^)ا/gu, '');
  if (stripped.length >= 2) variants.add(stripped);
  for (const base of [...variants]) {
    for (const prefix of ATTACHED_PREFIXES) variants.add(`${prefix}${base}`);
  }
  return `(${[...variants].map(variant => `${variant}:*`).join(' | ')})`;
}

function normalizeForMatch(value: unknown): string {
  return stripArabicMarks(String(value ?? ''))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

/**
 * Search the Quran with every content word of the question, not one derived term, and
 * order what comes back by how many of those words each ayah covers. One word in a
 * question about sadness («اشعر») matches nothing, which is why the companion used to
 * come back empty for the questions people actually ask.
 */
async function retrieveQuranByQuestion(question: string): Promise<SpiritualSource[]> {
  const terms = questionTokens(question).slice(0, 5);
  if (terms.length === 0) return [];
  const tsQuery = terms.map(arabicTermQuery).join(' | ');
  try {
    const rows = await supabaseServerContentRequest<Record<string, unknown>[]>(
      `/rest/v1/quran_ayahs?select=surah_id,ayah_number,text_ar,text_uthmani&searchable_normalized=fts.${encodeURIComponent(tsQuery)}&limit=60`,
    );
    return rows
      .map(row => {
        const text = normalizeForMatch(row.text_ar);
        const score = terms.filter(term => text.includes(term)).length;
        return { row, score };
      })
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(item => sourceFromRow(
        'quran',
        'آية قرآنية من مكتبة ZIKR',
        item.row,
        ['text_ar'],
        `سورة رقم ${String(item.row.surah_id ?? 'غير محدد')}، آية ${String(item.row.ayah_number ?? '')}`,
        ['text_uthmani', 'text_ar'],
      ))
      .filter((item): item is SpiritualSource => item !== null);
  } catch (error) {
    console.warn('[spiritual-retriever] quran by question failed', error instanceof Error ? error.message : error);
    return [];
  }
}

/**
 * The hand-checked ayat for the six states people actually ask about. These come first
 * because lexical search cannot reach them: the right ayah for sadness shares no word with
 * the question, so it has to be mapped rather than scored.
 */
async function retrieveComfortAyat(question: string): Promise<SpiritualSource[]> {
  const state = detectComfortState(question);
  if (!state) return [];
  const rows = await Promise.all(state.ayat.map(async ayah => {
    try {
      const found = await supabaseServerContentRequest<Record<string, unknown>[]>(
        `/rest/v1/quran_ayahs?select=surah_id,ayah_number,text_ar,text_uthmani&surah_id=eq.${ayah.surah}&ayah_number=eq.${ayah.ayah}&limit=1`,
      );
      return { ayah, row: found[0] };
    } catch {
      return { ayah, row: undefined };
    }
  }));
  return rows
    .filter((item): item is { ayah: typeof state.ayat[number]; row: Record<string, unknown> } => Boolean(item.row))
    .map(item => ({
      kind: 'quran' as const,
      label: `آية عن ${state.label}`,
      title: item.ayah.note,
      reference: `سورة رقم ${item.ayah.surah}، آية ${item.ayah.ayah}`,
      excerpt: excerpt(item.row.text_ar ?? item.row.text_uthmani),
      authority: 'primary' as const,
      curated: true,
    }))
    .filter(source => source.excerpt.length > 0);
}

/** «سورة رقم 9، آية 40» reads badly for a reader; show the surah by name. */
function withSurahName(reference: string): string {
  return reference.replace(/سورة رقم\s*(\d+)\s*[،,]\s*آية\s*(\d+)/, (_match, surahId, ayah) => {
    const name = getSurahName(Number(surahId));
    return name ? `${name}: ${ayah}` : `سورة ${surahId}: ${ayah}`;
  });
}


/**
 * Content about the product is not evidence about the religion.
 *
 * The site's own editorial and methodology articles describe how ZIKR writes and
 * publishes; they are what the method note is for. Cited under «الدليل» they tell a
 * reader that an article about the site answers his question about Islam — which is
 * the site citing itself as scripture. No amount of ranking fixes that, because on
 * some questions such an article is on-topic word for word.
 */
function aboutTheProduct(source: SpiritualSource): boolean {
  if (source.kind === 'site') return true;
  if (source.kind !== 'article') return false;
  // The article's own words, never the label the app stamps on its reference: every
  // article is labelled «مقال من مكتبة ZIKR», so reading the reference dropped the whole
  // table — «آداب تلاوة القرآن» among them — and left the answer to a story that merely
  // repeated «المصحف».
  const haystack = `${source.title} ${source.excerpt.slice(0, 600)}`;
  return /\bZIKR\b/i.test(haystack) || /zikr-(?:auto|article|editorial)/i.test(haystack) || haystack.includes('منصة ZIKR');
}


/**
 * A biography is evidence only when the question names the person or the event.
 *
 * «ما آداب قراءة المصحف؟» otherwise returns زيد بن ثابت and عثمان بن عفان, whose
 * biographies happen to contain «القراءة» and «المصحف». That is a near-match, not an
 * answer, and it reached the model, which then cited it. The rule belongs here, on the
 * source, so no later stage can resurrect it.
 */
const GENERIC_TOPIC_TOKENS = new Set([
  'مصحف', 'قراءة', 'قران', 'آداب', 'تلاوة', 'صلاة', 'صوم', 'زكاة', 'حج', 'ذكر', 'أذكار',
  'دعاء', 'أدعية', 'سيرة', 'قصة', 'قصص', 'صحابي', 'صحابة', 'نبي', 'أنبياء', 'غزوة',
  'غزوات', 'فتح', 'فتوحات', 'عهد', 'جمع', 'كتاب', 'سنة', 'حديث', 'آية', 'آيات', 'تفسير',
  'إسلام', 'مسلم', 'إيمان', 'عبادة', 'أخلاق', 'علم', 'درس', 'حكم', 'فضل', 'ثواب', 'أجر',
  'تاريخ', 'مكة', 'مدينة', 'مسجد', 'بيت', 'ماء', 'طعام', 'ليل', 'نهار', 'شهر', 'رمضان',
]);

/**
 * One gate for every source kind, applied where the data enters.
 *
 * A source belongs in the answer only when the question is about its subject, and the test
 * is the same whether the source is a verse, a hadith, a biography, a battle, an article or
 * a children's page. Per-kind rules are how four different near-matches got through: each
 * fix covered only the kind that had just been seen.
 *
 * Two cases, because a question either names a subject or names only a topic:
 *  - It names a subject (بدر, عثمان): the source must carry one of those distinctive words.
 *  - It names only topic vocabulary (آداب قراءة المصحف): the source must carry every one of
 *    those words, i.e. it has to be about exactly that topic. A story that happens to
 *    contain «المصحف» and «القراءة» is not about manners of recitation.
 */
function subjectMatch(source: SpiritualSource, tokens: string[], weights: LexemeWeight[]): boolean {
  if (tokens.length === 0) return false;
  // The library's own statistics decide, when they are available: a row belongs only if a
  // word the library rarely uses, or the question's words standing together in the row's
  // title, reach it. «فضل صيام يوم عرفة» has no such row, so it refuses instead of
  // answering with the best row that shares its common words.
  if (weights.length > 0) return carriesSubjectOfQuestion(source, tokens, weights);
  const hay = normalizeForMatch(
    `${source.title} ${source.label} ${source.excerpt} ${source.reference}`,
  );
  const covers = (list: string[]) => list.filter(token => hay.includes(token)).length;
  const distinctive = tokens.filter(token => !GENERIC_TOPIC_TOKENS.has(token));
  if (distinctive.length === 0) return covers(tokens) === tokens.length;
  // One distinctive word is the test. Requiring a second content word as well refused
  // sources that are exactly on subject when the question's second word is a synonym the
  // source does not spell («الغيبة» asked, «ذكرك أخاك بما يكره» answered).
  return covers(distinctive) >= 1;
}

const LIBRARY_TABLES: Record<string, {
  kind: SpiritualSourceKind;
  label: string;
  titleKeys: string[];
  contentKeys: string[];
  url?: (row: Record<string, unknown>) => string | undefined;
  /** Overrides the kind's default authority. Tafsir is commentary, not revelation. */
  authority?: SpiritualSource['authority'];
}> = {
  articles: { kind: 'article', label: 'مقال من مكتبة ZIKR', titleKeys: ['title'], contentKeys: ['content', 'summary'], url: row => row.slug ? `/library/${String(row.slug)}` : undefined },
  duas: { kind: 'dua', label: 'دعاء من مكتبة ZIKR', titleKeys: ['title_ar'], contentKeys: ['text_ar', 'source_ar', 'benefits_ar'], url: row => row.slug ? `/dua/${String(row.slug)}` : undefined },
  // A tafsir is a scholar's commentary on the verse, not the verse: it is labelled «site» so a
  // reader never reads commentary as revelation. The kind stays 'quran' because the row is a
  // verse reference and the answer resolves it to an ayah card.
  quran_tafsir: { kind: 'quran', label: 'تفسير قرآني متاح في ZIKR', titleKeys: ['author'], contentKeys: ['tafsir_ar'], authority: 'site' },
  prophets: { kind: 'prophet', label: 'قصة نبي من مكتبة ZIKR', titleKeys: ['name_ar'], contentKeys: ['bio_ar'], url: row => row.slug ? `/prophets/${String(row.slug)}` : undefined },
  companions: { kind: 'companion', label: 'صحابي من مكتبة ZIKR', titleKeys: ['name_ar'], contentKeys: ['bio_ar', 'category'], url: row => row.slug ? `/companions/${String(row.slug)}` : undefined },
  companion_stories: { kind: 'companion', label: 'قصة صحابي في ZIKR', titleKeys: ['title_ar'], contentKeys: ['content_ar'] },
  battles: { kind: 'battle', label: 'غزوة من مكتبة ZIKR', titleKeys: ['name_ar'], contentKeys: ['description_ar', 'date_hijri'], url: row => row.slug ? `/battles/${String(row.slug)}` : undefined },
  battle_events: { kind: 'battle', label: 'حدث من السيرة والغزوات في ZIKR', titleKeys: ['title_ar'], contentKeys: ['content_ar'] },
  // A hadith ranks in the same pass as every other table now, on the question's own words.
  // The old path queried one hand-picked word and ordered by hadith_number, so a purification
  // hadith that merely names عثمان in its chain arrived under a biography question.
  hadiths: { kind: 'hadith', label: 'حديث من مكتبة ZIKR', titleKeys: ['ref'], contentKeys: ['text_ar'], authority: 'primary' },
  // Kids content is a live surface (the /kids section and its games serve it), so it answers
  // from the same ranking under the same visibility contract the Kids pages enforce.
  kids_content: { kind: 'kids', label: 'محتوى أطفال من ZIKR', titleKeys: ['title_ar'], contentKeys: ['content_ar'] },
};

/** The ranked rows, in the library's order, as sources the gate and the prompt can read. */
async function retrieveLibrary(question: string): Promise<SpiritualSource[]> {
  const hits = await searchLibrary(question);
  return hits
    .map((hit): SpiritualSource | null => {
      const spec = LIBRARY_TABLES[hit.table];
      if (!spec) return null;
      const row = hit.row;
      const reference = hit.table === 'quran_tafsir'
        ? `سورة ${String(row.surah_id ?? '?')}، آية ${String(row.ayah_number ?? '?')} — ${String(row.author ?? 'غير محدد')}`
        // A hadith is evidence only with its degree: a reader who sees one without a grading
        // cannot weigh it, and the row already carries the grading of its own record.
        : hit.table === 'hadiths'
          ? `${String(row.ref ?? '')} — ${String(row.grade_ar ?? '')}`
          : `${spec.label} — ${String(spec.titleKeys.map(key => row[key]).find(value => String(value ?? '').trim()) ?? row.id ?? '')}`;
      const source = sourceFromRow(spec.kind, spec.label, row, spec.titleKeys, reference, spec.contentKeys, spec.url?.(row), spec.authority ?? 'site');
      return source ? { ...source, matchedLexemes: hit.matched } : null;
    })
    .filter((item): item is SpiritualSource => item !== null);
}

export async function retrieveSpiritualSources(question: string): Promise<SpiritualSource[]> {
  const query = searchTerm(question);
  if (!query) return [];
  // The library's own search: one ranked pass over every published table, queried with
  // the question's words as written. The per-table ilike filters this replaces each
  // answered their own question and together produced the wrong battle.
  const [library, ayat] = await Promise.all([
    retrieveLibrary(question).catch(error => {
      console.warn('[spiritual-retriever] library search unavailable', error instanceof Error ? error.message : error);
      return [] as SpiritualSource[];
    }),
    // The Quran is in the app, so a question about a battle the Quran names should be able
    // to reach the verse that names it. The library only holds tafsir rows, and 3:123
    // «ولقد نصركم الله ببدر» never ranked for a بدر question: the verse itself was only
    // reachable through a path nothing called.
    retrieveQuranByQuestion(question).catch(error => {
      console.warn('[spiritual-retriever] quran search unavailable', error instanceof Error ? error.message : error);
      return [] as SpiritualSource[];
    }),
  ]);

  const comfort = await retrieveComfortAyat(question);
  // No gap-filling: a path may not run because another path found nothing. If the right
  // source is not found the answer refuses, which is a correct answer. A filler is not.
  const sources = [...comfort, ...ayat, ...library];

  const seen = new Set<string>();
  const deduped = sources
    .map(source => ({ ...source, reference: withSurahName(source.reference) }))
    .filter(source => {
    const key = `${source.kind}:${source.reference}:${source.excerpt}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return source.excerpt.length > 0;
    });
  // Retrieval returns everything that matched any single word; the reader deserves the
  // sources that cover the question, best first, not whichever query answered first.
  const tokens = questionTokens(question);
  const weights = await questionLexemeWeights(question).catch(() => [] as LexemeWeight[]);
  // A question about something this library does not hold is a refusal, not the closest row.
  if (!questionAnswerableByLibrary(tokens, weights)) return [];
  // A curated row is chosen for a state of mind, not for its words: the ayah for sadness
  // shares no word with «أشعر بالحزن». Word-matching it drops it every time, which left the
  // comfort answer with no source at all. Its selection rule is the hand check, so the word
  // gate does not apply to it — and it still only fills an empty ranking.
  const evidence = deduped
    .filter(source => !aboutTheProduct(source))
    .filter(source => source.curated || subjectMatch(source, tokens, weights))
    // A verse whose own opening does not name the question's subject is a verse about
    // something else: 3:140 is about أُحد and only mentions بدر in passing. No verse is
    // better than a verse about another battle.
    .filter(source => source.curated || source.kind !== 'quran' || passageOpensOnSubject(source, tokens, weights));
  const curated = evidence.filter(source => source.curated);
  // The library already ordered these against the question; re-scoring them in the app
  // only shuffles them. What the app still owns is dropping a row that contradicts the
  // question's own word (الأولى against الكبرى).
  const ranked = dropContradictedAlternatives(evidence.filter(source => !source.curated), tokens);
  // The library's ranking leads. A curated path (a verse chosen for a state of mind) fills
  // only when the ranking has nothing to offer, because a curated row that leads is a
  // source line under a claim the question did not ask about.
  const ordered = ranked.length > 0 ? [...ranked, ...curated] : curated;
  return ordered.slice(0, MAX_SOURCES);
}


export function formatSourcesForPrompt(sources: SpiritualSource[]): string {
  if (!sources.length) return 'لم يتم العثور على مصدر مطابق في مكتبة ZIKR لهذه الرسالة.';
  // The library already ranked these against the question, so the first row is the answer's
  // basis and the rest are only context. Left to itself the answer picked a lower row and
  // put it under «الدليل», which is a source line for a claim the question did not ask.
  const lead = 'المصدر 1 هو الصف الذي رتّبته مكتبة ZIKR أولًا لهذا السؤال، والجواب يُبنى عليه وحده. إن لم يكن المصدر 1 يجيب عن السؤال فقل إن المكتبة لا تحوي نصًّا كافيًا، ولا تجب من صف أدنى ولا تستشهد به.\n\n';
  return lead + sources.map((source, index) => (
    `[المصدر ${index + 1}] النوع: ${source.label}\nالعنوان: ${source.title}\nالمرجع: ${source.reference}\nالنص: ${source.excerpt}`
  )).join('\n\n');
}
