#!/usr/bin/env node
/**
 * Apply the editorial English for one prophet's sections from
 * content/i18n/prophet-sections.en.json (the "prophets" block).
 *
 *   node scripts/i18n/apply-prophet-sections-en.mjs --prophet musa
 *   node scripts/i18n/apply-prophet-sections-en.mjs --prophet musa --apply
 *   node scripts/i18n/apply-prophet-sections-en.mjs --prophet musa --revert --apply
 *
 * Each entry is matched by its Arabic title, not by order or id: if a section is renamed or
 * reordered the script refuses to write rather than putting the wrong English on it. The
 * Quranic-text sections are not handled here; they share one framing and are applied by
 * apply-prophet-section-framing-en.mjs.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const CONTENT_PATH = path.join(ROOT, 'content/i18n/prophet-sections.en.json');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => { const index = args.indexOf(name); return index === -1 ? null : args[index + 1]; };

const PROPHET = value('--prophet');
const APPLY = flag('--apply');
const REVERT = flag('--revert');
const JSON_OUT = flag('--json');

if (!PROPHET) {
  console.error('Pass --prophet <slug>, for example --prophet musa.');
  process.exit(1);
}
const PREV_PATH = path.join(ROOT, `content/i18n/prophet-sections.${PROPHET}.prev.json`);

function resolveSupabase() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) throw new Error('Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.');
  return { url, key };
}

async function loadSections(supabase, slug) {
  const prophetResponse = await fetch(`${supabase.url}/rest/v1/prophets?slug=eq.${encodeURIComponent(slug)}&select=id,slug`, {
    headers: { apikey: supabase.key, Authorization: `Bearer ${supabase.key}` },
  });
  if (!prophetResponse.ok) throw new Error(`Reading the prophet failed: ${prophetResponse.status}`);
  const [prophet] = await prophetResponse.json();
  if (!prophet) throw new Error(`No prophet with slug "${slug}".`);
  const response = await fetch(
    `${supabase.url}/rest/v1/prophet_sections?prophet_id=eq.${encodeURIComponent(prophet.id)}&select=id,title_ar,title_en,content_ar,content_en,section_type,order_num&order=order_num.asc`,
    { headers: { apikey: supabase.key, Authorization: `Bearer ${supabase.key}` } },
  );
  if (!response.ok) throw new Error(`Reading sections failed: ${response.status} ${await response.text()}`);
  return response.json();
}

async function patch(supabase, id, body) {
  const response = await fetch(`${supabase.url}/rest/v1/prophet_sections?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { apikey: supabase.key, Authorization: `Bearer ${supabase.key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Writing ${id} failed: ${response.status} ${await response.text()}`);
}

async function main() {
  const supabase = resolveSupabase();
  const rows = await loadSections(supabase, PROPHET);
  const plan = [];

  if (REVERT) {
    const prev = JSON.parse(await readFile(PREV_PATH, 'utf8'));
    for (const [id, values] of Object.entries(prev.sections ?? {})) {
      const row = rows.find((item) => item.id === id);
      if (!row) { plan.push({ id, status: 'missing-row' }); continue; }
      plan.push({ id, title_ar: row.title_ar, status: 'revert' });
      if (APPLY) {
        const body = { content_en: values.content_en };
        if (typeof values.title_en === 'string') body.title_en = values.title_en;
        await patch(supabase, id, body);
      }
    }
    return report(plan, APPLY, 'revert');
  }

  const content = JSON.parse(await readFile(CONTENT_PATH, 'utf8'));
  const entries = [...(content.shared ?? []), ...(content.prophets?.[PROPHET] ?? [])];
  if (!entries.length) throw new Error(`No English for prophet "${PROPHET}" in ${CONTENT_PATH}.`);

  for (const entry of entries) {
    const row = rows.find((item) => item.title_ar === entry.expectedTitleAr);
    if (!row) {
      throw new Error(`No section of "${PROPHET}" titled "${entry.expectedTitleAr}". Refusing to write: the section changed shape.`);
    }
    const nextTitle = entry.titleEn ?? row.title_en;
    const titleChanges = Boolean(entry.titleEn) && row.title_en !== entry.titleEn;
    if (row.content_en === entry.contentEn && !titleChanges) { plan.push({ id: row.id, title_ar: row.title_ar, status: 'unchanged' }); continue; }
    plan.push({
      id: row.id,
      title_ar: row.title_ar,
      from: row.content_en ?? '',
      to: entry.contentEn,
      titleFrom: titleChanges ? row.title_en : undefined,
      titleTo: titleChanges ? nextTitle : undefined,
      status: 'write',
    });
  }
  for (const row of rows.filter((item) => item.section_type === 'stories')) plan.push({ id: row.id, title_ar: row.title_ar, status: 'quran-text-section' });

  const writes = plan.filter((item) => item.status === 'write');
  if (APPLY && writes.length) {
    const prev = { comment: `Previous English for ${PROPHET}'s sections, recorded by --apply.`, recordedAt: new Date().toISOString(), sections: {} };
    for (const item of writes) {
      const row = rows.find((entry) => entry.id === item.id);
      prev.sections[item.id] = { title_ar: row.title_ar, title_en: row.title_en, content_en: row.content_en };
    }
    await writeFile(PREV_PATH, `${JSON.stringify(prev, null, 2)}\n`, 'utf8');
    for (const item of writes) {
      const body = { content_en: item.to };
      if (item.titleTo) body.title_en = item.titleTo;
      await patch(supabase, item.id, body);
    }
  }
  return report(plan, APPLY, 'apply');
}

function report(plan, applied, mode) {
  if (JSON_OUT) { process.stdout.write(`${JSON.stringify({ mode, applied, plan }, null, 2)}\n`); return; }
  const counts = plan.reduce((acc, item) => { acc[item.status] = (acc[item.status] ?? 0) + 1; return acc; }, {});
  console.log(`${mode === 'revert' ? 'Revert' : 'Apply'} plan for ${PROPHET} (${applied ? 'writing' : 'dry run, nothing written'}):`);
  for (const item of plan) {
    if (item.status === 'write') {
      if (item.titleTo) console.log(`  title: ${JSON.stringify(item.titleFrom)} -> ${JSON.stringify(item.titleTo)}`);
      console.log(`  ${item.title_ar}: ${JSON.stringify((item.from ?? '').slice(0, 50))} -> ${JSON.stringify(item.to.slice(0, 50))}`);
    }
    else if (item.status !== 'unchanged') console.log(`  ${item.title_ar}: ${item.status}`);
  }
  console.log(`\n${Object.entries(counts).map(([status, count]) => `${count} ${status}`).join(', ') || 'nothing to do'}`);
  if (!applied && counts.write) console.log('Re-run with --apply to write these rows.');
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
