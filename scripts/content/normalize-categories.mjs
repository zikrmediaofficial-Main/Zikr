#!/usr/bin/env node
/**
 * article_categories rows carry UUID ids and a slug. The app filters by slug,
 * so any article file holding a UUID is invisible under its category.
 * This rewrites UUID category ids to their slug and reports the mapping.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;
const DIR = path.join(process.cwd(), 'content', 'articles');

const res = await fetch(`${SUPABASE_URL}/rest/v1/article_categories?select=id,slug&limit=100`, {
  headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
});
if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
const map = new Map((await res.json()).map((r) => [r.id, r.slug]));

let rewritten = 0;
for (const file of (await readdir(DIR)).filter((f) => f.endsWith('.json'))) {
  const full = path.join(DIR, file);
  const row = JSON.parse(await readFile(full, 'utf8'));
  const slug = map.get(row.category_id);
  if (!slug) continue;
  row.category_id = slug;
  await writeFile(full, JSON.stringify(row, null, 2) + '\n', 'utf8');
  rewritten += 1;
}
console.log(JSON.stringify({ categories: map.size, rewritten }, null, 2));
