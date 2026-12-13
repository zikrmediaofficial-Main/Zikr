#!/usr/bin/env node
/**
 * One companion is stored twice: a stub row `bilal` (one generic Arabic sentence,
 * unpublished, English filler) and the real row `bilal-ibn-rabah` (684-character
 * biography, published). One companion story still points at the stub.
 *
 * Dry run by default. --apply repoints the stories to the keeper and retires the
 * stub; --delete additionally removes the stub row. Deletion is the only step here
 * that cannot be undone by re-running, which is why it is a separate flag.
 *
 *   node scripts/data/merge-duplicate-companion.mjs
 *   node scripts/data/merge-duplicate-companion.mjs --apply
 *   node scripts/data/merge-duplicate-companion.mjs --apply --delete
 */
import { readFileSync } from 'node:fs';

const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const DELETE = args.has('--delete');

const KEEPER_SLUG = 'bilal-ibn-rabah';
const STUB_SLUG = 'bilal';

const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');

const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };

async function get(path) {
  const response = await fetch(`${url}/rest/v1/${path}`, { headers });
  if (!response.ok) throw new Error(`GET ${path} failed: ${response.status} ${await response.text()}`);
  return response.json();
}

async function patch(path, body) {
  const response = await fetch(`${url}/rest/v1/${path}`, { method: 'PATCH', headers, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`PATCH ${path} failed: ${response.status} ${await response.text()}`);
  return response.json();
}

async function remove(path) {
  const response = await fetch(`${url}/rest/v1/${path}`, { method: 'DELETE', headers });
  if (!response.ok) throw new Error(`DELETE ${path} failed: ${response.status} ${await response.text()}`);
}

const rows = await get(`companions?select=id,slug,name_ar,name_en,bio_ar,published&slug=in.(${KEEPER_SLUG},${STUB_SLUG})`);
const keeper = rows.find((row) => row.slug === KEEPER_SLUG);
const stub = rows.find((row) => row.slug === STUB_SLUG);
if (!keeper || !stub) throw new Error(`Expected both ${KEEPER_SLUG} and ${STUB_SLUG}; found ${rows.map((row) => row.slug).join(', ')}`);
if (keeper.name_en !== stub.name_en) {
  console.log(`Names differ now (${keeper.name_en} vs ${stub.name_en}); nothing to merge.`);
  process.exit(0);
}
if (keeper.bio_ar.length <= stub.bio_ar.length) {
  throw new Error(`The keeper's Arabic biography (${keeper.bio_ar.length}) is not longer than the stub's (${stub.bio_ar.length}); refusing to guess which row is real.`);
}

const stories = await get(`companion_stories?select=id,title_ar,companion_id&companion_id=eq.${stub.id}`);
console.log(`Stub ${stub.id} (unpublished, ${stub.bio_ar.length} chars of Arabic) shares its name with ${keeper.id} (published, ${keeper.bio_ar.length} chars).`);
console.log(`Stories pointing at the stub: ${stories.length}${stories.length ? ` (${stories.map((s) => s.title_ar).join(', ')})` : ''}`);
console.log(DELETE ? 'Plan: repoint the stories, then delete the stub row.' : 'Plan: repoint the stories and retire the stub (no delete).');

if (!APPLY) {
  console.log('\nDry run, nothing written. Re-run with --apply.');
  process.exit(0);
}

for (const story of stories) {
  await patch(`companion_stories?id=eq.${story.id}`, { companion_id: keeper.id });
  console.log(`repointed story ${story.id} "${story.title_ar}"`);
}
if (DELETE) {
  await remove(`companions?id=eq.${stub.id}`);
  console.log(`deleted stub ${stub.id}`);
} else {
  await patch(`companions?id=eq.${stub.id}`, {
    published: false,
    metadata: { duplicate_of: KEEPER_SLUG, retired_reason: 'Duplicate row: one generic sentence, superseded by the full biography.' },
  });
  console.log(`retired stub ${stub.id}`);
}
