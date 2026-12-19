import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { getBundledLongformArticles } from '../../src/features/articles/services/articles';
import { normalizeArabicSearchText } from '../../src/lib/search/arabic-normalization';
import {
  ARTICLE_SEARCH_INDEX_PATH,
  articleSearchHaystack,
  articleSearchSubtitle,
  matchArticleSearchIndex,
  type ArticleSearchIndexRow,
} from '../../src/features/search/services/article-search-index';

/**
 * The index and the editorial modules must agree, or search answers two different things
 * depending on whether the asset could be read.
 *
 * This is not a test of the builder's arithmetic: it recomputes what search would match straight
 * from getBundledLongformArticles, which is what the fallback path uses, and compares that with
 * the committed file. An article edited without running
 * scripts/build-article-search-index.ts therefore fails here instead of shipping a file that
 * quietly misses the new words.
 *
 * The terms are fixed on purpose. They cover a word that appears in every article (الله), a word
 * in a title, a multi-word phrase, a diacritised spelling that must normalise to the plain one
 * (ٱلصَّلَاة), a phrase that appears in no article, and a Latin control.
 */
const FIXED_TERMS = [
  'الله',
  'الزكاة',
  'أركان الإسلام',
  'الصلاة',
  'ٱلصَّلَاة',
  'الإيمان',
  'الحج',
  'الصيام',
  'رمضان',
  'الوضوء',
  'زكاة الفطر',
  'بر الوالدين',
  'الصبر',
  'الصدقة',
  'التوبة',
  'عقيدة',
  'صلاة الجماعة',
  'xxqqzz',
];

// MAX_RESULTS_PER_TYPE in src/features/search/services/search.ts. Not imported: a test that
// reads the cap from the code under test cannot notice the cap changing.
const PER_TYPE_CAP = 6;

const indexPath = fileURLToPath(new URL(`../../public/${ARTICLE_SEARCH_INDEX_PATH}`, import.meta.url));

function committedIndex(): { count?: number; articles: ArticleSearchIndexRow[] } {
  return JSON.parse(readFileSync(indexPath, 'utf8')) as { count?: number; articles: ArticleSearchIndexRow[] };
}

test('the committed index covers every bundled article and nothing else', async () => {
  const articles = await getBundledLongformArticles('ar');
  const index = committedIndex();

  assert.ok(articles.length > 0, 'the bundled corpus is empty, so this test would prove nothing');
  assert.equal(index.count, articles.length, 'the file\'s own count disagrees with the corpus');
  assert.equal(index.articles.length, articles.length, 'the file has a different number of rows than the corpus');

  const sourceSlugs = articles.map((article) => article.slug).sort();
  const indexSlugs = index.articles.map((row) => row.s).sort();
  assert.deepEqual(indexSlugs, sourceSlugs, 'the index and the editorial modules name different articles');
});

test('every row carries the same id, title, subtitle and haystack the modules produce', async () => {
  const articles = await getBundledLongformArticles('ar');
  const bySlug = new Map(articles.map((article) => [article.slug, article]));

  for (const row of committedIndex().articles) {
    const article = bySlug.get(row.s);
    assert.ok(article, `the index has a row for ${row.s}, which no module defines`);

    assert.equal(row.i, String(article.id ?? article.slug), `${row.s}: id`);
    assert.equal(row.t, article.title ?? '', `${row.s}: title`);
    assert.equal(row.u, articleSearchSubtitle(article), `${row.s}: subtitle`);
    assert.equal(row.h, articleSearchHaystack(article), `${row.s}: haystack`);
  }
});

test('the index matches the same articles as the modules for every fixed term', async () => {
  const articles = await getBundledLongformArticles('ar');
  const rows = committedIndex().articles;

  for (const term of FIXED_TERMS) {
    const needle = normalizeArabicSearchText(term);
    const expected = articles
      .filter((article) => articleSearchHaystack(article).includes(needle))
      .map((article) => article.slug);
    const actual = matchArticleSearchIndex(rows, needle, new Set(), PER_TYPE_CAP).map((result) =>
      (result.href ?? '').replace('/library/', ''),
    );

    assert.deepEqual(actual, expected.slice(0, PER_TYPE_CAP), `«${term}» answers differently from the index than from the modules`);
  }
});

test('the fixed terms include a word that matches everything and one that matches nothing', async () => {
  const rows = committedIndex().articles;
  const everything = matchArticleSearchIndex(rows, normalizeArabicSearchText('الله'), new Set(), rows.length);
  const nothing = matchArticleSearchIndex(rows, normalizeArabicSearchText('xxqqzz'), new Set(), rows.length);

  assert.equal(everything.length, rows.length, 'الله no longer reaches every article, so the corpus or the normaliser changed');
  assert.equal(nothing.length, 0, 'a term that appears nowhere returned results');
});

test('a result already answered elsewhere is not shown twice, and the cap holds', () => {
  const rows = committedIndex().articles;
  const needle = normalizeArabicSearchText('الله');

  const capped = matchArticleSearchIndex(rows, needle, new Set(), PER_TYPE_CAP);
  assert.equal(capped.length, PER_TYPE_CAP, 'the per-type cap is not applied');

  const first = capped[0];
  assert.ok(first.href, 'an article result without a link cannot be deduplicated or opened');
  // Keyed by slug, because that is the only thing the three href shapes share: the RPC answers
  // /content/{slug} and /articles/{slug} for an article this branch renders at /library/{slug}.
  const slug = (first.href as string).replace('/library/', '');
  const withoutFirst = matchArticleSearchIndex(rows, needle, new Set([slug]), PER_TYPE_CAP);
  assert.ok(
    !withoutFirst.some((result) => result.href === first.href),
    'an article the index already answered came back a second time',
  );
  assert.equal(withoutFirst.length, PER_TYPE_CAP, 'dropping one answered article should pull the next one in, not shorten the page');
});

test('an empty query returns nothing rather than every article', () => {
  assert.deepEqual(matchArticleSearchIndex(committedIndex().articles, '', new Set(), PER_TYPE_CAP), []);
});
