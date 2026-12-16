#!/usr/bin/env node
/**
 * Phase 1 — content as files.
 * Reads articles + content_library from Supabase REST and writes them into
 * content/articles/<slug>.json plus an index and a merge report.
 * Runtime data (views, search counters) stays in the database.
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !KEY) {
  console.error('missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_ANON_KEY');
  process.exit(1);
}

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'content', 'articles');
const PAGE = 500;

const ARTICLE_FIELDS = [
  'id','slug','title_ar','title_en','summary_ar','summary_en','content_ar','content_en',
  'author','category_id','tags','featured_image_url','metadata','published','created_at',
];

async function fetchAll(table, select) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=${select}&order=id&offset=${from}&limit=${PAGE}`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
    });
    if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
    const batch = await res.json();
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return rows;
}

const normalize = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

function articleFile(row) {
  const out = {};
  for (const f of ARTICLE_FIELDS) out[f] = row[f] ?? null;
  return out;
}

const articles = await fetchAll('articles', ARTICLE_FIELDS.join(','));
const library = await fetchAll('content_library', 'id,slug,title_ar,body_ar,published');

/**
 * `published` is a decision, not a snapshot value, and this script copies it with everything else.
 *
 * On 2026-12-15 the rows published 28 articles their files hold unpublished and 11 more their
 * metadata holds, so running this to refresh one category id would have written published:true for
 * all 175 rows and put 39 articles live - the flip, executed by a script, without the switch and
 * without the holds. A command whose name says "export" must not publish.
 *
 * So it stops when the row and the file disagree about `published`, names them, and asks for
 * --allow-published-changes when that is really what someone means.
 */
const ALLOW_PUBLISHED_CHANGES = process.argv.includes('--allow-published-changes');
const isTrue = (value) => value === true || String(value ?? '').toLowerCase() === 'true';

if (!ALLOW_PUBLISHED_CHANGES) {
  const publishedMismatches = [];
  for (const row of articles) {
    const slug = String(row.slug ?? '').trim();
    if (!slug) continue;
    let existing = null;
    try {
      existing = JSON.parse(await readFile(path.join(OUT_DIR, `${slug}.json`), 'utf8'));
    } catch {
      existing = null;
    }
    if (!existing && isTrue(row.published)) {
      // No file yet and the row publishes it: writing the file publishes the article, because the
      // page renders files. Eleven rows are in this position and held by their metadata.
      publishedMismatches.push({ slug, file: null, row: true });
      continue;
    }
    if (existing && isTrue(existing.published) !== isTrue(row.published)) {
      publishedMismatches.push({ slug, file: isTrue(existing.published), row: isTrue(row.published) });
    }
  }
  if (publishedMismatches.length > 0) {
    const sample = publishedMismatches.slice(0, 10).map((m) => `${m.slug} (${m.file === null ? 'no file yet' : `file ${m.file}`}, row ${m.row})`).join('; ');
    console.error(
      `[export-articles] refusing: ${publishedMismatches.length} article(s) disagree with their row about published - ${sample}${publishedMismatches.length > 10 ? ` and ${publishedMismatches.length - 10} more` : ''}.`,
    );
    console.error(
      '[export-articles] copying those would publish or unpublish them, which is not what an export means. Re-run with --allow-published-changes if that is the intent, and say so where the run is recorded.',
    );
    process.exit(1);
  }
}

await mkdir(OUT_DIR, { recursive: true });

const index = [];
const bySlug = new Map();
let written = 0;

for (const row of articles) {
  const slug = String(row.slug ?? '').trim();
  if (!slug) continue;
  if (bySlug.has(slug)) {
    bySlug.get(slug).push(row);
    continue;
  }
  bySlug.set(slug, [row]);
  await writeFile(path.join(OUT_DIR, `${slug}.json`), JSON.stringify(articleFile(row), null, 2) + '\n', 'utf8');
  written += 1;
  index.push({ slug, id: row.id, title_ar: row.title_ar, category_id: row.category_id, published: row.published === true, file: `content/articles/${slug}.json` });
}

await writeFile(path.join(ROOT, 'content', 'articles.index.json'), JSON.stringify({ generated_at: new Date().toISOString(), count: index.length, articles: index }, null, 2) + '\n', 'utf8');

const articleSlugs = new Set(bySlug.keys());
const librarySlugs = new Set(library.map((r) => String(r.slug ?? '').trim()).filter(Boolean));
const shared = [...librarySlugs].filter((s) => articleSlugs.has(s));
const differing = [];
for (const row of library) {
  const slug = String(row.slug ?? '').trim();
  const target = bySlug.get(slug)?.[0];
  if (!target) continue;
  const a = normalize(row.body_ar);
  const b = normalize(target.content_ar ?? target.content);
  if (a && b && a !== b) differing.push({ slug, library_chars: a.length, article_chars: b.length });
}

const duplicates = [...bySlug.entries()].filter(([, rows]) => rows.length > 1).map(([slug, rows]) => ({ slug, count: rows.length }));

const report = {
  generated_at: new Date().toISOString(),
  articles_rows: articles.length,
  articles_written: written,
  duplicate_slugs: duplicates,
  library_rows: library.length,
  library_slug_overlap: shared.length,
  library_body_differs: differing.length,
  library_differs_sample: differing.slice(0, 10),
};
await writeFile(path.join(ROOT, 'content', 'articles.report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log(JSON.stringify({ articles_rows: articles.length, written, library_rows: library.length, overlap: shared.length, differs: differing.length, dupes: duplicates.length }, null, 2));
