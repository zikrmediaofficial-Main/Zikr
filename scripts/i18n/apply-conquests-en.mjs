#!/usr/bin/env node
/**
 * Apply the English conquest descriptions in content/i18n/conquests.en.json to
 * conquests.description_en.
 *
 * All fifteen rows carried one identical placeholder string, so the table had no English at
 * all rather than thin English.
 *
 *   node scripts/i18n/apply-conquests-en.mjs            # diff only
 *   node scripts/i18n/apply-conquests-en.mjs --apply
 *   node scripts/i18n/apply-conquests-en.mjs --revert --apply
 *
 * Dry run by default; --apply records the previous description_en for --revert; idempotent.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const CONTENT_PATH = path.join(ROOT, 'content/i18n/conquests.en.json');
const PREV_PATH = path.join(ROOT, 'content/i18n/conquests.en.prev.json');
const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const REVERT = args.has('--revert');

const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' };

async function patch(id, body) {
  const r = await fetch(`${url}/rest/v1/conquests?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`PATCH ${id} failed: ${r.status} ${await r.text()}`);
}

const content = JSON.parse(await readFile(CONTENT_PATH, 'utf8')).conquests ?? {};
const ids = Object.keys(content);
const rows = await (async () => {
  const r = await fetch(`${url}/rest/v1/conquests?select=id,name_ar,description_en&id=in.(${ids.join(',')})`, { headers });
  if (!r.ok) throw new Error(`GET failed: ${r.status} ${await r.text()}`);
  return r.json();
})();
const byId = new Map(rows.map((r) => [r.id, r]));
const plan = [];

if (REVERT) {
  const prev = JSON.parse(await readFile(PREV_PATH, 'utf8'));
  for (const [id, descriptionEn] of Object.entries(prev.conquests ?? {})) {
    if (!byId.has(id)) { plan.push({ id, status: 'missing-row' }); continue; }
    plan.push({ id, status: 'revert' });
    if (APPLY) await patch(id, { description_en: descriptionEn });
  }
} else {
  for (const [id, entry] of Object.entries(content)) {
    const row = byId.get(id);
    if (!row) { plan.push({ id, status: 'missing-row' }); continue; }
    if (entry.expectedNameAr && row.name_ar !== entry.expectedNameAr) {
      throw new Error(`Row ${id} now holds "${row.name_ar}", expected "${entry.expectedNameAr}". Refusing to write.`);
    }
    if (row.description_en === entry.descriptionEn) { plan.push({ id, name: row.name_ar, status: 'unchanged' }); continue; }
    plan.push({ id, name: row.name_ar, status: 'write', from: row.description_en ?? '', to: entry.descriptionEn });
  }
  const writes = plan.filter((p) => p.status === 'write');
  if (APPLY && writes.length) {
    const prev = { comment: 'Previous description_en values, recorded by --apply. --revert restores them.', recordedAt: new Date().toISOString(), conquests: {} };
    for (const w of writes) prev.conquests[w.id] = w.from;
    await writeFile(PREV_PATH, `${JSON.stringify(prev, null, 2)}\n`, 'utf8');
    for (const w of writes) await patch(w.id, { description_en: w.to });
  }
}

const counts = plan.reduce((acc, p) => { acc[p.status] = (acc[p.status] ?? 0) + 1; return acc; }, {});
for (const p of plan) if (p.status !== 'unchanged') console.log(`  ${p.name ?? p.id}: ${p.status}`);
console.log(`${APPLY ? 'applied' : 'dry run'}: ${Object.entries(counts).map(([s, c]) => `${c} ${s}`).join(', ') || 'nothing to do'}`);
