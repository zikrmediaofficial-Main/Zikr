#!/usr/bin/env node
/**
 * Phase 1 — content_library merge.
 * Compares every content_library row with the article that shares its slug and
 * writes content/library-merge.json: identical, differs (with a similarity
 * ratio and which body is longer), or orphan (no article at all).
 * Read-only: nothing is deleted or rewritten here.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !KEY) { console.error('missing supabase env'); process.exit(1); }

const ROOT = process.cwd();
const ART_DIR = path.join(ROOT, 'content', 'articles');

const normalize = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
const words = (s) => normalize(s).split(' ').filter(Boolean);

/** Dice coefficient over word bigrams — cheap, no deps. */
function similarity(a, b) {
  const grams = (s) => {
    const w = words(s);
    const out = new Map();
    for (let i = 0; i < w.length - 1; i++) {
      const g = `${w[i]} ${w[i + 1]}`;
      out.set(g, (out.get(g) ?? 0) + 1);
    }
    return out;
  };
  const A = grams(a), B = grams(b);
  let overlap = 0, totalA = 0, totalB = 0;
  for (const [, n] of A) totalA += n;
  for (const [g, n] of B) { totalB += n; overlap += Math.min(n, A.get(g) ?? 0); }
  if (!totalA || !totalB) return 0;
  return (2 * overlap) / (totalA + totalB);
}

const res = await fetch(`${SUPABASE_URL}/rest/v1/content_library?select=id,slug,title_ar,body_ar,summary_ar,review_status,published,updated_at&limit=1000`, {
  headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
});
if (!res.ok) throw new Error(`content_library: ${res.status} ${await res.text()}`);
const library = await res.json();

const files = (await readdir(ART_DIR)).filter((f) => f.endsWith('.json'));
const articles = new Map();
for (const f of files) {
  const row = JSON.parse(await readFile(path.join(ART_DIR, f), 'utf8'));
  articles.set(String(row.slug), row);
}

const identical = [], differs = [], orphan = [];
for (const row of library) {
  const slug = String(row.slug ?? '').trim();
  const article = articles.get(slug);
  if (!article) { orphan.push({ slug, title: row.title_ar, library_chars: normalize(row.body_ar).length, published: row.published === true }); continue; }
  const a = normalize(row.body_ar), b = normalize(article.content_ar);
  if (a === b) { identical.push({ slug }); continue; }
  differs.push({
    slug,
    similarity: Number(similarity(a, b).toFixed(3)),
    library_chars: a.length,
    article_chars: b.length,
    longer: a.length === b.length ? 'equal' : a.length > b.length ? 'library' : 'article',
    library_title: row.title_ar,
    article_title: article.title_ar,
  });
}

differs.sort((x, y) => x.similarity - y.similarity);
const out = {
  generated_at: new Date().toISOString(),
  library_rows: library.length,
  article_files: files.length,
  identical: identical.length,
  differs: differs.length,
  orphan: orphan.length,
  differs_rows: differs,
  orphan_rows: orphan,
};
await writeFile(path.join(ROOT, 'content', 'library-merge.json'), JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ library_rows: library.length, identical: identical.length, differs: differs.length, orphan: orphan.length, median_similarity: differs[Math.floor(differs.length / 2)]?.similarity ?? null }, null, 2));
