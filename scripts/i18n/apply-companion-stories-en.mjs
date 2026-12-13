#!/usr/bin/env node
/**
 * Apply the English companion stories in content/i18n/companion-stories.en.json to
 * companion_stories.content_en.
 *
 *   node scripts/i18n/apply-companion-stories-en.mjs            # diff only
 *   node scripts/i18n/apply-companion-stories-en.mjs --apply
 *   node scripts/i18n/apply-companion-stories-en.mjs --revert --apply
 *
 * Each entry is matched by row id and checked against expectedTitleAr, so a swapped row
 * fails loudly instead of receiving another story. Dry run by default; --apply records the
 * previous content_en for --revert. Idempotent both ways.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const CONTENT_PATH = path.join(ROOT, 'content/i18n/companion-stories.en.json');
const PREV_PATH = path.join(ROOT, 'content/i18n/companion-stories.en.prev.json');
const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const REVERT = args.has('--revert');

const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' };

const content = JSON.parse(await readFile(CONTENT_PATH, 'utf8')).stories ?? {};
const ids = Object.keys(content);
const rows = await (async () => {
  const r = await fetch(`${url}/rest/v1/companion_stories?select=id,title_ar,content_en&id=in.(${ids.join(',')})`, { headers });
  if (!r.ok) throw new Error(`GET failed: ${r.status} ${await r.text()}`);
  return r.json();
})();
const byId = new Map(rows.map((r) => [r.id, r]));
const plan = [];

async function patch(id, body) {
  const r = await fetch(`${url}/rest/v1/companion_stories?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`PATCH ${id} failed: ${r.status} ${await r.text()}`);
}

if (REVERT) {
  const prev = JSON.parse(await readFile(PREV_PATH, 'utf8'));
  for (const [id, contentEn] of Object.entries(prev.stories ?? {})) {
    if (!byId.has(id)) { plan.push({ id, status: 'missing-row' }); continue; }
    plan.push({ id, status: 'revert' });
    if (APPLY) await patch(id, { content_en: contentEn });
  }
} else {
  for (const [id, entry] of Object.entries(content)) {
    const row = byId.get(id);
    if (!row) { plan.push({ id, status: 'missing-row' }); continue; }
    if (entry.expectedTitleAr && row.title_ar !== entry.expectedTitleAr) {
      throw new Error(`Row ${id} now holds "${row.title_ar}", expected "${entry.expectedTitleAr}". Refusing to write.`);
    }
    if (row.content_en === entry.contentEn) { plan.push({ id, title: row.title_ar, status: 'unchanged' }); continue; }
    plan.push({ id, title: row.title_ar, status: 'write', from: row.content_en ?? '', to: entry.contentEn });
  }
  const writes = plan.filter((p) => p.status === 'write');
  if (APPLY && writes.length) {
    const prev = { comment: 'Previous content_en values, recorded by --apply. --revert restores them.', recordedAt: new Date().toISOString(), stories: {} };
    for (const w of writes) prev.stories[w.id] = w.from;
    await writeFile(PREV_PATH, `${JSON.stringify(prev, null, 2)}\n`, 'utf8');
    for (const w of writes) await patch(w.id, { content_en: w.to });
  }
}

const counts = plan.reduce((acc, p) => { acc[p.status] = (acc[p.status] ?? 0) + 1; return acc; }, {});
for (const p of plan) if (p.status !== 'unchanged') console.log(`  ${p.title ?? p.id}: ${p.status}`);
console.log(`${APPLY ? 'applied' : 'dry run'}: ${Object.entries(counts).map(([s, c]) => `${c} ${s}`).join(', ') || 'nothing to do'}`);
