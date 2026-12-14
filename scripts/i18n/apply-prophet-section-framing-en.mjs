#!/usr/bin/env node
/**
 * Fix the English framing on the 25 prophet_sections rows that hold Quranic text.
 *
 * Those rows (section_type = 'stories') carry the Arabic passages of each prophet's story.
 * Their English said "This section is an original editorial summary for educational use",
 * which tells a reader that the Quran is our summary of the Quran. On a site whose claim is
 * that its text is trustworthy, that is worse than a thin translation.
 *
 *   node scripts/i18n/apply-prophet-section-framing-en.mjs            # show the diff
 *   node scripts/i18n/apply-prophet-section-framing-en.mjs --apply    # write it
 *   node scripts/i18n/apply-prophet-section-framing-en.mjs --revert --apply
 *
 * Dry run by default. --apply records the previous title_en and content_en of every row it
 * touches in content/i18n/prophet-sections.en.prev.json; --revert restores them. Both are
 * idempotent.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const CONTENT_PATH = path.join(ROOT, 'content/i18n/prophet-sections.en.json');
const PREV_PATH = path.join(ROOT, 'content/i18n/prophet-sections.en.prev.json');

const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const REVERT = args.has('--revert');
const JSON_OUT = args.has('--json');

function resolveSupabase() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) throw new Error('Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.');
  return { url, key };
}

async function rows({ url, key }) {
  const response = await fetch(
    `${url}/rest/v1/prophet_sections?section_type=eq.stories&select=id,prophet_id,title_ar,title_en,content_en&order=prophet_id.asc`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } },
  );
  if (!response.ok) throw new Error(`Reading prophet_sections failed: ${response.status} ${await response.text()}`);
  return response.json();
}

async function patch(supabase, id, body) {
  const response = await fetch(`${supabase.url}/rest/v1/prophet_sections?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      apikey: supabase.key,
      Authorization: `Bearer ${supabase.key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Writing ${id} failed: ${response.status} ${await response.text()}`);
}

async function main() {
  const supabase = resolveSupabase();
  const current = await rows(supabase);
  const plan = [];

  if (REVERT) {
    const prev = JSON.parse(await readFile(PREV_PATH, 'utf8'));
    for (const [id, values] of Object.entries(prev.sections ?? {})) {
      const row = current.find((item) => item.id === id);
      if (!row) { plan.push({ id, status: 'missing-row' }); continue; }
      if (row.title_en === values.title_en && row.content_en === values.content_en) {
        plan.push({ id, status: 'already-reverted' }); continue;
      }
      plan.push({ id, status: 'revert', title_ar: row.title_ar });
      if (APPLY) await patch(supabase, id, values);
    }
    return report(plan, APPLY, 'revert');
  }

  const content = JSON.parse(await readFile(CONTENT_PATH, 'utf8')).quranText;
  const mismatched = current.filter((row) => row.title_ar !== content.expectedTitleAr);
  if (mismatched.length) {
    throw new Error(
      `${mismatched.length} section(s) of type 'stories' do not carry the expected Arabic title; refusing to write. First: ${mismatched[0].id} "${mismatched[0].title_ar}"`,
    );
  }

  const writes = current.filter((row) => row.title_en !== content.titleEn || row.content_en !== content.contentEn);
  for (const row of writes) {
    plan.push({ id: row.id, status: 'write', title_ar: row.title_ar, from: row.content_en ?? '', to: content.contentEn });
  }
  for (const row of current.filter((item) => !writes.includes(item))) plan.push({ id: row.id, status: 'unchanged' });

  if (APPLY && writes.length) {
    const prev = { comment: 'Previous English on the Quranic-text sections, recorded by --apply. --revert restores it.', recordedAt: new Date().toISOString(), sections: {} };
    for (const row of writes) prev.sections[row.id] = { title_en: row.title_en, content_en: row.content_en };
    await writeFile(PREV_PATH, `${JSON.stringify(prev, null, 2)}\n`, 'utf8');
    for (const row of writes) await patch(supabase, row.id, { title_en: content.titleEn, content_en: content.contentEn });
  }
  return report(plan, APPLY, 'apply');
}

function report(plan, applied, mode) {
  if (JSON_OUT) {
    process.stdout.write(`${JSON.stringify({ mode, applied, plan }, null, 2)}\n`);
    return;
  }
  const counts = plan.reduce((acc, item) => { acc[item.status] = (acc[item.status] ?? 0) + 1; return acc; }, {});
  console.log(`${mode === 'revert' ? 'Revert' : 'Apply'} plan (${applied ? 'writing' : 'dry run, nothing written'}):`);
  for (const item of plan.filter((entry) => entry.status === 'write' || entry.status === 'revert')) {
    console.log(`  ${item.id}: ${JSON.stringify((item.from ?? '').slice(0, 60))} -> ${JSON.stringify((item.to ?? '').slice(0, 60))}`);
  }
  console.log(`\n${Object.entries(counts).map(([status, count]) => `${count} ${status}`).join(', ') || 'nothing to do'}`);
  if (!applied && counts.write) console.log('Re-run with --apply to write these rows.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
