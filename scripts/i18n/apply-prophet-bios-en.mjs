#!/usr/bin/env node
/**
 * Apply the English prophet biographies in content/i18n/prophets.bio.en.json to
 * prophets.bio_en.
 *
 * Dry run by default: prints what would change and exits. Nothing is written
 * until --apply is passed, because the database wins over the bundled JSON
 * (see resolveCanonicalPublished / src/features/prophets/services/prophets.ts),
 * so a wrong write is a wrong page on all 25 prophet routes and in every
 * meta description that reads bio_en.
 *
 *   node scripts/i18n/apply-prophet-bios-en.mjs            # show the diff
 *   node scripts/i18n/apply-prophet-bios-en.mjs --apply    # write it
 *   node scripts/i18n/apply-prophet-bios-en.mjs --revert   # restore the values
 *                                                          # recorded at apply time
 *
 * --apply records the previous bio_en of every row it touches in
 * content/i18n/prophets.bio.en.prev.json, which --revert reads back. Both are
 * idempotent: re-running --apply with unchanged content writes nothing.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const CONTENT_PATH = path.join(ROOT, 'content/i18n/prophets.bio.en.json');
const PREV_PATH = path.join(ROOT, 'content/i18n/prophets.bio.en.prev.json');

const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const REVERT = args.has('--revert');
const JSON_OUT = args.has('--json');

function resolveSupabase() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!url || !key) {
    throw new Error(
      'Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY before running this script.',
    );
  }
  return { url, key };
}

async function loadContent() {
  const raw = JSON.parse(await readFile(CONTENT_PATH, 'utf8'));
  const bios = raw?.bios;
  if (!bios || typeof bios !== 'object') {
    throw new Error(`${CONTENT_PATH} has no "bios" object.`);
  }
  for (const [slug, value] of Object.entries(bios)) {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new Error(`Empty biography for "${slug}" in ${CONTENT_PATH}.`);
    }
  }
  return bios;
}

async function fetchProphets({ url, key }) {
  const response = await fetch(`${url}/rest/v1/prophets?select=id,slug,bio_en,bio_ar&order=order_num.asc`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!response.ok) {
    throw new Error(`Reading prophets failed: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function patchBio({ url, key }, id, bioEn) {
  const response = await fetch(`${url}/rest/v1/prophets?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ bio_en: bioEn }),
  });
  if (!response.ok) {
    throw new Error(`Writing ${id} failed: ${response.status} ${await response.text()}`);
  }
}

async function main() {
  const supabase = resolveSupabase();
  const rows = await fetchProphets(supabase);
  const bySlug = new Map(rows.map((row) => [row.slug, row]));

  if (REVERT) {
    let prev;
    try {
      prev = JSON.parse(await readFile(PREV_PATH, 'utf8'));
    } catch {
      throw new Error(`No ${PREV_PATH} to revert from. It is written by --apply.`);
    }
    const plan = [];
    for (const [slug, bioEn] of Object.entries(prev.bios ?? {})) {
      const row = bySlug.get(slug);
      if (!row) {
        plan.push({ slug, status: 'missing-row' });
        continue;
      }
      if (row.bio_en === bioEn) {
        plan.push({ slug, status: 'already-reverted' });
        continue;
      }
      plan.push({ slug, status: 'revert', id: row.id, to: bioEn });
      if (APPLY) await patchBio(supabase, row.id, bioEn);
    }
    return report(plan, { applied: APPLY, mode: 'revert' });
  }

  const bios = await loadContent();
  const plan = [];
  for (const [slug, bioEn] of Object.entries(bios)) {
    const row = bySlug.get(slug);
    if (!row) {
      plan.push({ slug, status: 'missing-row' });
      continue;
    }
    if (row.bio_en === bioEn) {
      plan.push({ slug, status: 'unchanged' });
      continue;
    }
    plan.push({
      slug,
      status: 'write',
      id: row.id,
      from: row.bio_en ?? '',
      to: bioEn,
    });
  }
  const known = new Set(Object.keys(bios));
  for (const row of rows) {
    if (!known.has(row.slug)) plan.push({ slug: row.slug, status: 'no-content' });
  }

  const writes = plan.filter((item) => item.status === 'write');
  if (APPLY && writes.length > 0) {
    const prev = { comment: 'Previous bio_en values, recorded by apply-prophet-bios-en.mjs --apply. --revert restores these.', recordedAt: new Date().toISOString(), bios: {} };
    for (const item of writes) prev.bios[item.slug] = item.from;
    await writeFile(PREV_PATH, `${JSON.stringify(prev, null, 2)}\n`, 'utf8');
    for (const item of writes) await patchBio(supabase, item.id, item.to);
  }
  return report(plan, { applied: APPLY, mode: 'apply' });
}

function report(plan, { applied, mode }) {
  if (JSON_OUT) {
    process.stdout.write(`${JSON.stringify({ mode, applied, plan }, null, 2)}\n`);
    return;
  }
  const counts = plan.reduce((acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`${mode === 'revert' ? 'Revert' : 'Apply'} plan (${applied ? 'writing' : 'dry run, nothing written'}):`);
  for (const item of plan) {
    if (item.status === 'write' || item.status === 'revert') {
      console.log(`  ${item.slug}: ${JSON.stringify((item.from ?? '').slice(0, 70))} -> ${JSON.stringify(item.to.slice(0, 70))}`);
    } else if (item.status !== 'unchanged') {
      console.log(`  ${item.slug}: ${item.status}`);
    }
  }
  console.log(
    `\n${Object.entries(counts).map(([status, count]) => `${count} ${status}`).join(', ') || 'nothing to do'}`,
  );
  if (!applied && counts.write) {
    console.log('Re-run with --apply to write these rows.');
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
