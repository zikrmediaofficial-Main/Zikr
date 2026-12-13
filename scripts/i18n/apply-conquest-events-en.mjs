#!/usr/bin/env node
/**
 * Apply the English conquest event bodies in content/i18n/conquest-events.en.json to
 * conquest_events.content_en.
 *
 * All sixty rows carried one identical placeholder string. Two of the four section types
 * repeat the same Arabic on every conquest and are written once in the file's "shared"
 * block; the other two differ per conquest and are matched by row id.
 *
 *   node scripts/i18n/apply-conquest-events-en.mjs            # diff only
 *   node scripts/i18n/apply-conquest-events-en.mjs --apply
 *   node scripts/i18n/apply-conquest-events-en.mjs --revert --apply
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const CONTENT_PATH = path.join(ROOT, 'content/i18n/conquest-events.en.json');
const PREV_PATH = path.join(ROOT, 'content/i18n/conquest-events.en.prev.json');
const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const REVERT = args.has('--revert');

const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' };

async function patch(id, body) {
  const r = await fetch(`${url}/rest/v1/conquest_events?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`PATCH ${id} failed: ${r.status} ${await r.text()}`);
}

const content = JSON.parse(await readFile(CONTENT_PATH, 'utf8'));
const shared = content.shared ?? {};
const events = content.events ?? {};
const rows = await (async () => {
  const r = await fetch(`${url}/rest/v1/conquest_events?select=id,title_ar,content_en&limit=200`, { headers });
  if (!r.ok) throw new Error(`GET failed: ${r.status} ${await r.text()}`);
  return r.json();
})();
const byId = new Map(rows.map((r) => [r.id, r]));
const plan = [];

const planned = [];
if (REVERT) {
  const prev = JSON.parse(await readFile(PREV_PATH, 'utf8'));
  for (const [id, contentEn] of Object.entries(prev.events ?? {})) planned.push({ id, to: contentEn, from: 'current', status: 'revert' });
} else {
  for (const row of rows) {
    const sharedBody = shared[row.title_ar];
    const entry = events[row.id];
    const body = entry?.contentEn ?? sharedBody;
    if (!body) { plan.push({ id: row.id, title: row.title_ar, status: 'no-content' }); continue; }
    if (entry && entry.expectedTitleAr && row.title_ar !== entry.expectedTitleAr) {
      throw new Error(`Row ${row.id} now holds "${row.title_ar}", expected "${entry.expectedTitleAr}". Refusing to write.`);
    }
    if (row.content_en === body) { plan.push({ id: row.id, title: row.title_ar, status: 'unchanged' }); continue; }
    plan.push({ id: row.id, title: row.title_ar, status: 'write', from: row.content_en ?? '', to: body });
  }
  const writes = plan.filter((p) => p.status === 'write');
  if (APPLY && writes.length) {
    const prev = { comment: 'Previous content_en values, recorded by --apply. --revert restores them.', recordedAt: new Date().toISOString(), events: {} };
    for (const w of writes) prev.events[w.id] = w.from;
    await writeFile(PREV_PATH, `${JSON.stringify(prev, null, 2)}\n`, 'utf8');
    for (const w of writes) await patch(w.id, { content_en: w.to });
  }
  const counts = plan.reduce((acc, p) => { acc[p.status] = (acc[p.status] ?? 0) + 1; return acc; }, {});
  console.log(`${APPLY ? 'applied' : 'dry run'}: ${Object.entries(counts).map(([s, c]) => `${c} ${s}`).join(', ') || 'nothing to do'}`);
  process.exit(0);
}

for (const item of planned) {
  if (!byId.has(item.id)) continue;
  if (APPLY) await patch(item.id, { content_en: item.to });
}
console.log(`${APPLY ? 'applied' : 'dry run'}: ${planned.length} revert`);
