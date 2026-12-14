#!/usr/bin/env node
/**
 * Apply the English companion biographies in content/i18n/companions.bio.en.json to
 * companions.bio_en.
 *
 *   node scripts/i18n/apply-companions-bio-en.mjs            # diff only
 *   node scripts/i18n/apply-companions-bio-en.mjs --apply
 *   node scripts/i18n/apply-companions-bio-en.mjs --revert --apply
 *
 * Each entry is matched by slug and checked against expectedNameAr, so a row that is renamed
 * or swapped fails loudly instead of receiving another companion's biography. Dry run by
 * default; --apply records the previous bio_en for --revert. Idempotent both ways.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const CONTENT_PATH = path.join(ROOT, 'content/i18n/companions.bio.en.json');
const PREV_PATH = path.join(ROOT, 'content/i18n/companions.bio.en.prev.json');
const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const REVERT = args.has('--revert');

const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' };

async function get(p) {
  const r = await fetch(`${url}/rest/v1/${p}`, { headers });
  if (!r.ok) throw new Error(`GET failed: ${r.status} ${await r.text()}`);
  return r.json();
}
async function patch(id, body) {
  const r = await fetch(`${url}/rest/v1/companions?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`PATCH ${id} failed: ${r.status} ${await r.text()}`);
}

const content = JSON.parse(await readFile(CONTENT_PATH, 'utf8')).bios ?? {};
const slugs = Object.keys(content);
const rows = await get(`companions?select=id,slug,name_ar,bio_en&slug=in.(${slugs.join(',')})`);
const bySlug = new Map(rows.map((r) => [r.slug, r]));
const plan = [];

if (REVERT) {
  const prev = JSON.parse(await readFile(PREV_PATH, 'utf8'));
  for (const [slug, bioEn] of Object.entries(prev.bios ?? {})) {
    const row = bySlug.get(slug);
    if (!row) { plan.push({ slug, status: 'missing-row' }); continue; }
    plan.push({ slug, status: 'revert' });
    if (APPLY) await patch(row.id, { bio_en: bioEn });
  }
} else {
  for (const [slug, entry] of Object.entries(content)) {
    const row = bySlug.get(slug);
    if (!row) { plan.push({ slug, status: 'missing-row' }); continue; }
    if (entry.expectedNameAr && row.name_ar !== entry.expectedNameAr) {
      throw new Error(`Slug ${slug} now holds "${row.name_ar}", expected "${entry.expectedNameAr}". Refusing to write.`);
    }
    if (row.bio_en === entry.bioEn) { plan.push({ slug, status: 'unchanged' }); continue; }
    plan.push({ slug, status: 'write', from: row.bio_en ?? '', to: entry.bioEn, id: row.id });
  }
  const writes = plan.filter((p) => p.status === 'write');
  if (APPLY && writes.length) {
    const prev = { comment: 'Previous bio_en values, recorded by --apply. --revert restores them.', recordedAt: new Date().toISOString(), bios: {} };
    for (const w of writes) prev.bios[w.slug] = w.from;
    await writeFile(PREV_PATH, `${JSON.stringify(prev, null, 2)}\n`, 'utf8');
    for (const w of writes) await patch(w.id, { bio_en: w.to });
  }
}

const counts = plan.reduce((acc, p) => { acc[p.status] = (acc[p.status] ?? 0) + 1; return acc; }, {});
for (const p of plan) if (p.status !== 'unchanged') console.log(`  ${p.slug}: ${p.status}`);
console.log(`${APPLY ? 'applied' : 'dry run'}: ${Object.entries(counts).map(([s, c]) => `${c} ${s}`).join(', ') || 'nothing to do'}`);
