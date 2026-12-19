import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

/**
 * One article, one row.
 *
 * The search function returns an article twice when the same slug exists in public.articles and in
 * public.content_library - once at /articles/{slug}, once at /content/{slug} - and the page cannot
 * dedupe it because both rows come from the same function. Measured on production on 2026-12-19
 * with q=الزكاة: zakat-digital-guidance and zikr-article-expansion-12 each appeared twice.
 *
 * The dedupe lives in the function, so this test reads the migration that puts it there and checks
 * the two things that make it work: the key is the slug for the article-shaped types, and the row
 * that survives is chosen deliberately rather than by luck. The behavioural proof is a query
 * against the database after the migration applies; this is the proof that the migration says what
 * it means, which is what a repository can hold on its own.
 */
const migrationsDir = new URL('../../supabase/migrations/', import.meta.url);
const dedupeMigration = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .map((name) => ({ name, sql: readFileSync(new URL(name, migrationsDir), 'utf8') }))
  .filter((entry) => entry.sql.includes('DISTINCT ON (dedupe_key)'))
  .sort((left, right) => left.name.localeCompare(right.name))
  .at(-1);

test('a migration exists that dedupes search results by slug', () => {
  assert.ok(dedupeMigration, 'no migration dedupes search_public_content by slug');
  assert.match(dedupeMigration.name, /search_public_content.*dedupe/);
});

test('the dedupe key is the slug for every article-shaped href', () => {
  const sql = dedupeMigration!.sql;
  // The three shapes the corpus uses for an article: the legacy table, the library, and the page
  // the bundle branch renders. A key built from one shape would leave the other two duplicated.
  assert.match(sql, /r\.type IN \('article', 'content', 'library'\)/);
  assert.match(sql, /regexp_replace\(r\.href, '\^\/\(articles\|content\|library\)\/', ''\)/);
});

test('everything that is not an article keeps its own row', () => {
  const sql = dedupeMigration!.sql;
  // The key falls back to the row id, so verses, hadiths, prophets and the rest cannot collide
  // with each other through a shared slug.
  assert.match(sql, /ELSE r\.id\s+END AS dedupe_key/);
});

test('the surviving row is chosen on purpose, not by the order the union happened to produce', () => {
  const sql = dedupeMigration!.sql;
  assert.match(sql, /ORDER BY dedupe_key, r\.score DESC, r\.type_preference, r\.title/);
  assert.match(sql, /CASE r\.type WHEN 'content' THEN 0 WHEN 'article' THEN 1 ELSE 0 END AS type_preference/);
});

test('the dedupe did not cost the caps or the timeout the function carries', () => {
  const sql = dedupeMigration!.sql;
  assert.match(sql, /WHERE r\.type_rank<=6/, 'the per-type cap must still be applied before the dedupe');
  assert.match(sql, /LIMIT 57/, 'the hadith per-book cap must survive');
  assert.match(sql, /SET statement_timeout TO '5s'/, 'replacing the body must carry the 5 second timeout, not inherit 20');
  assert.match(sql, /strpos\(fn, 'dedupe_key'\) = 0/, 'the migration must fail if the dedupe is missing afterwards');
});
