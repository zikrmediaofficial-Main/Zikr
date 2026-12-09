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
