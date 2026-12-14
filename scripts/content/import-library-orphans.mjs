#!/usr/bin/env node
/**
 * The 28 content_library rows with no article twin. They are imported as
 * article files marked published:false, so nothing new goes public until it
 * passes the 700-word bar. The library row stays untouched.
 */
import { readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;
const DIR = path.join(process.cwd(), 'content', 'articles');
const merge = JSON.parse(await readFile(path.join(process.cwd(), 'content', 'library-merge.json'), 'utf8'));

const CATEGORY = {
  'zikr-article-deep': 'tazkiyah', 'dhikr': 'tazkiyah', 'morning-evening': 'tazkiyah',
};

const res = await fetch(`${SUPABASE_URL}/rest/v1/content_library?select=id,slug,title_ar,title_en,summary_ar,body_ar,body_en,author,author_name,category,tags,cover_url,published,created_at&limit=1000`, {
  headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
});
if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
const rows = new Map((await res.json()).map((r) => [r.slug, r]));

const orphans = merge.orphan_rows.map((o) => o.slug);
const imported = [];
for (const slug of orphans) {
  const row = rows.get(slug);
  if (!row) continue;
  const file = path.join(DIR, `${slug}.json`);
  try { await access(file); continue; } catch {}
  const category = row.category && ['aqeedah','fiqh','history','quran','tazkiyah'].includes(row.category)
    ? row.category
    : (Object.entries(CATEGORY).find(([k]) => slug.includes(k))?.[1] ?? 'tazkiyah');
  const out = {
    id: row.id, slug: row.slug, title_ar: row.title_ar, title_en: row.title_en ?? null,
    summary_ar: row.summary_ar ?? null, summary_en: null,
    content_ar: row.body_ar ?? null, content_en: row.body_en ?? null,
    author: row.author_name ?? row.author ?? null, category_id: category,
    tags: row.tags ?? null, featured_image_url: row.cover_url ?? null, metadata: null,
    published: false, created_at: row.created_at ?? null,
  };
  await writeFile(file, JSON.stringify(out, null, 2) + '\n', 'utf8');
  imported.push({ slug, chars: (out.content_ar ?? '').length, category });
}

await writeFile(path.join(process.cwd(), 'content', 'library-orphans-import.json'), JSON.stringify({
  generated_at: new Date().toISOString(), imported: imported.length, rows: imported,
}, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ imported: imported.length, shortest: Math.min(...imported.map((i) => i.chars)) }, null, 2));
