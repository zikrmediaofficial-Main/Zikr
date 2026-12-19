import { execFileSync } from 'node:child_process';
import { migrationInventory } from './lib/android-pack-freshness.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assertCanonicalSupabaseProjectUrl } from './lib/canonical-supabase-project.mjs';
import { getBlockedKidsRoutes, getPublishedKidsRoutes, resolveOfflineDatasetMinimum } from './lib/offline-kids-route-safety.mjs';
import { getPublishedParentScope, isParentScopedOfflineDataset } from './lib/offline-export-parent-scope.mjs';
import { getBlockedPublishedContentRoutes } from './lib/offline-export-route-pruning.mjs';
import { loadPreviousOfflineSnapshot } from './lib/offline-previous-snapshot.mjs';
import { pageRequest, pageSizeFor, parseFilters, parseOrder } from "./lib/offline-export-keyset.mjs";

const root = process.cwd();
const outputDir = path.join(root, 'public/offline-content/v1');
const rawSupabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const apiKey = (serviceRoleKey || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLIC_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '').trim();

// Check raw credentials before constructing the canonical URL. Referencing the
// later supabaseUrl binding here would hit its temporal dead zone and crash every
// ordinary build and scheduled snapshot refresh before the intended guard runs.
if (!rawSupabaseUrl || !apiKey) {
  if (process.argv.includes('--required')) {
    throw new Error('Offline snapshot refresh requires SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and a protected Supabase key.');
  }
  // Ordinary app builds never refresh the snapshot. The scheduled/manual
  // GitHub workflow invokes this script with --required and commits a complete,
  // validated snapshot before a subsequent deployment picks it up.
  console.warn('[offline-export] No Supabase credentials; keeping the committed public snapshot unchanged.');
  process.exit(0);
}

if (process.argv.includes('--required') && !serviceRoleKey) {
  throw new Error('Offline snapshot refresh requires a protected SUPABASE_SERVICE_ROLE_KEY so Kids visibility and route revocation are complete.');
}

const supabaseUrl = assertCanonicalSupabaseProjectUrl(rawSupabaseUrl);

// Migration IDs are labels, not dates; the repo contains future-stamped IDs.
// Only an export following an actual production coverage check can attest this.
const required = process.argv.includes('--required');
const migrations = required ? migrationInventory() : undefined;
if (migrations) {
  const projectRef = new URL(supabaseUrl).hostname.split('.')[0];
  execFileSync('python3', ['scripts/verify-production-migration-coverage.py'], {
    env: { ...process.env, EXPECTED_PROJECT_REF: projectRef },
    stdio: 'inherit',
  });
}


// The kids catalog declares its audience as an age band (age_group) while some
// rows leave the numeric age_min/age_max null. Normalize the bounds from the
// band so the offline snapshot always carries a numeric age, matching the
// database backfill in migration 20261203030000.
function normalizeKidsAgeBounds(row) {
  if (!row || typeof row.age_group !== 'string') return row;
  const match = /^(\d{1,2})-(\d{1,2})$/.exec(row.age_group);
  if (!match) return row;
  const ageMin = row.age_min ?? Number(match[1]);
  const ageMax = row.age_max ?? Number(match[2]);
  if (ageMin === row.age_min && ageMax === row.age_max) return row;
  return { ...row, age_min: ageMin, age_max: ageMax };
}

/**
 * The basmala is not part of ayah 1 of any surah except the first.
 *
 * The stored text carries it merged into ayah 1 for every surah opening except 1 and 9, because
 * that is how the source edition was imported. On the mushaf page it is rendered as its own
 * header element, so a reader never sees it inside the ayah; in this offline export there is no
 * such element, so the merged form is what a client would cache and index. Anything that counts
 * or indexes words off this file is then four words out at the head of 112 surahs, which on a
 * word-level caption means the highlight starts on the wrong word.
 *
 * Surah 1 is left alone because there the basmala *is* ayah 1, and surah 9 has none to strip.
 */
const BASMALA_WORDS = 4;
const stripDiacritics = (value) => value.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u06DD\u08D3-\u08FF]/g, '');

function stripLeadingBasmala(row) {
  const surah = Number(row.surah_id);
  const ayah = Number(row.ayah_number);
  if (surah === 1 || surah === 9 || ayah !== 1) return row;
  const text = typeof row.text_uthmani === 'string' ? row.text_uthmani : '';
  if (!text) return row;
  const words = text.trimStart().split(/\s+/);
  if (words.length <= BASMALA_WORDS) return row;
  // Compare without diacritics, because two surahs write it with a shadda on the ba.
  const head = stripDiacritics(words.slice(0, BASMALA_WORDS).join(' ')).replace(/\s+/g, ' ').trim();
  if (head !== stripDiacritics('بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ')) return row;
  return { ...row, text_uthmani: words.slice(BASMALA_WORDS).join(' ') };
}

const datasets = [
  ['surahs', 'quran_surahs', 'select=*', 'order=order.asc,id.asc'],
  ['ayahs', 'quran_ayahs', 'select=*', 'order=surah_id.asc,ayah_number.asc,id.asc'],
  ['tafsir', 'quran_tafsir', 'select=*', 'order=surah_id.asc,ayah_number.asc,author.asc,id.asc'],
  ['hadith_books', 'hadith_books', 'select=*', 'order=slug.asc,id.asc'],
  ['hadith', 'hadiths', 'select=*', 'published=eq.true', 'order=book_id.asc,hadith_number.asc,id.asc'],
  ['prophets', 'prophets', 'select=*', 'published=eq.true', 'order=order_num.asc,id.asc'],
  ['prophet_sections', 'prophet_sections', 'select=*', 'order=prophet_id.asc,order_num.asc,id.asc'],
  ['battles', 'battles', 'select=*', 'published=eq.true', 'order=order_num.asc,id.asc'],
  ['battle_events', 'battle_events', 'select=*', 'order=battle_id.asc,order_num.asc,id.asc'],
  ['conquests', 'conquests', 'select=*', 'published=eq.true', 'order=order_num.asc,id.asc'],
  ['conquest_events', 'conquest_events', 'select=*', 'order=conquest_id.asc,order_num.asc,id.asc'],
  ['articles', 'articles', 'select=*', 'published=eq.true', 'order=created_at.desc,id.asc'],
  ['duas', 'duas', 'select=*', 'published=eq.true', 'order=created_at.asc,id.asc'],
  ['kids', 'kids_content', 'select=*', 'published=eq.true', 'is_active=eq.true', 'order=created_at.asc,id.asc'],
  ['companions', 'companions', 'select=*', 'published=eq.true', 'order=order_num.asc,id.asc'],
  ['stories', 'stories', 'select=id,slug,title,content,mood,category,created_at,updated_at,published,metadata,summary,is_approved', 'published=eq.true', 'is_approved=eq.true', 'user_id=is.null', 'order=created_at.desc,id.asc'],
  ['article_categories', 'article_categories', 'select=*', 'published=eq.true', 'is_active=eq.true', 'order=slug.asc,id.asc'],
  ['companion_stories', 'companion_stories', 'select=*', 'order=companion_id.asc,order_num.asc,id.asc'],
  ['scholars', 'scholars', 'select=*', 'published=eq.true', 'order=name_ar.asc,id.asc'],
  ['tawasheeh', 'tawasheeh', 'select=*', 'published=eq.true', 'is_active=eq.true', 'order=created_at.asc,id.asc'],
  ['quran_reciters', 'quran_reciters', 'select=*', 'order=name_ar.asc,id.asc'],
  ['quran_audio', 'quran_audio', 'select=id,surah_id,reciter_id,audio_url,source_url,retrieved_at', 'order=surah_id.asc,reciter_id.asc,id.asc'],
  ['kids_games', 'kids_games', 'select=*', 'published=eq.true', 'order=order_index.asc,id.asc'],
  ['kids_game_levels', 'kids_game_levels', 'select=*', 'published=eq.true', 'order=game_id.asc,level_no.asc,id.asc'],
  ['dua_categories', 'dua_categories', 'select=*', 'published=eq.true', 'is_active=eq.true', 'order=slug.asc,id.asc'],
];

const minimumRecords = {
  surahs: 114,
  ayahs: 6000,
  tafsir: 6000,
  hadith_books: 1,
  hadith: 2000,
  prophets: 25,
  prophet_sections: 100,
  battles: 20,
  battle_events: 50,
  conquests: 10,
  conquest_events: 30,
  articles: 10,
  duas: 20,
  kids: 20,
  companions: 10,
  stories: 10,
  article_categories: 3,
  companion_stories: 10,
  scholars: 5,
  tawasheeh: 5,
  quran_reciters: 100,
  quran_audio: 10000,
  kids_games: 10,
  kids_game_levels: 500,
  dua_categories: 3,
};

/**
 * How many rows the walk should find, so a short walk fails instead of shipping a short pack.
 *
 * Keyset paging has one failure mode OFFSET does not: a predicate that is subtly wrong skips rows
 * silently, and the export would write a pack that is missing hadiths with nothing to show for it.
 * The count is read first and compared after, and a mismatch is an error rather than a warning.
 */
async function exactCount(table, filters) {
  const params = new URLSearchParams();
  for (const filter of filters) {
    const index = filter.indexOf('=');
    params.append(filter.slice(0, index), filter.slice(index + 1));
  }
  const response = await fetch(`${supabaseUrl}/rest/v1/${table}?${params}`, {
    method: 'HEAD',
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      Prefer: 'count=exact',
      Range: '0-0',
    },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    const body = (await response.text()).slice(0, 400);
    throw new Error(`Offline export could not count ${table} (${response.status}): ${body}`);
  }
  const range = response.headers.get('content-range') ?? '';
  const total = Number(range.split('/')[1]);
  return Number.isFinite(total) ? total : null;
}

/**
 * The floor and the budget for shrinking a page after a statement timeout.
 *
 * A page that is too big for the API's statement ceiling is a real, observed failure: measured on
 * 2026-12-19, a 2,000-row page of hadiths returns 57014 at 10.0 s while the same function at 250
 * rows returns 200. It is per-dataset cost rather than a blanket size limit - quran_tafsir at 2,000
 * rows succeeds in 5.4 s - which is why one fixed page size was always going to be fragile and why
 * the answer is to shrink the page that failed rather than to pick a smaller constant for every
 * table.
 */
const MIN_PAGE_SIZE = 25;
const MAX_PAGE_HALVINGS = 6;

/** A statement timeout, as the API reports it: a 57014 code, or the message when the body is text. */
function isStatementTimeout(detail) {
  return /"code"\s*:\s*"57014"/.test(detail) || /statement timeout/i.test(detail);
}

/**
 * One ordered page, asked for directly instead of through the page function.
 *
 * A dataset ordered in two directions has no row comparison to page by: (a, b) > (x, y) is not the
 * order `a desc, b asc` describes, and the function refuses it rather than walking it wrongly. The
 * two datasets in that shape, articles and stories, hold 175 and 21 rows, so they never take a
 * second page - the reason the function refuses them is the same reason they do not need it.
 *
 * They also cannot be asked for through it: the function returns one jsonb value, and aggregating
 * articles costs 5.3 s in the database and 7.3 MB on the wire, which does not fit the API's
 * statement ceiling. A plain GET returns the same rows without building that value. The function
 * exists for the deep keyset walks, and these two tables are not one.
 */
async function fetchOrderedPage(table, filters, orderFilter) {
  const pageSize = pageSizeFor(table);
  const params = new URLSearchParams();
  for (const filter of filters) {
    if (filter.startsWith('order=')) continue;
    const index = filter.indexOf('=');
    params.append(filter.slice(0, index), filter.slice(index + 1));
  }
  params.set('order', orderFilter.replace(/^order=/, ''));
  params.set('limit', String(pageSize));
  const request = () =>
    fetch(`${supabaseUrl}/rest/v1/${table}?${params}`, {
      headers: { apikey: apiKey, Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(120_000),
    });
  let response = await request();
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 800);
    // This dataset is fetched in one page, so halving the limit would export fewer rows than the
    // table holds. The count check further down would catch that, but the code should not create
    // the situation: one retry at the same size for a busy moment, then say so.
    if (isStatementTimeout(detail)) {
      console.warn(`[offline-export] ${table}: statement timeout on its single ${pageSize}-row page; retrying once at the same size`);
      response = await request();
      if (!response.ok) {
        const again = (await response.text()).slice(0, 800);
        throw new Error(
          `Offline export could not read ${table}: a statement timeout twice on a single ${pageSize}-row page. ` +
            `This dataset is ordered in two directions, so it is fetched in one request and cannot be paged smaller without losing rows: ${again}`,
        );
      }
    } else {
      throw new Error(`Offline export failed for ${table} (${response.status}): ${detail}`);
    }
  }
  const page = await response.json();
  if (!Array.isArray(page)) throw new Error(`Offline export returned a non-array for ${table}.`);
  return page;
}

const effectivePageSizes = new Map();

async function fetchAll(table, filters) {
  const orderFilter = filters.find((filter) => filter.startsWith('order='));
  if (!orderFilter) throw new Error(`Offline export needs an order for ${table} to page by keyset.`);
  const order = parseOrder(orderFilter);
  if (order.some((entry) => !entry.ascending) && order.some((entry) => entry.ascending)) {
    return fetchOrderedPage(table, filters, orderFilter);
  }
  const predicates = parseFilters(filters);
  // Wide tables page smaller: a 1,000-row page of hadiths is ~2 MB of bodies and spends most of
  // the statement budget on serialisation. See pageSizeFor.
  let pageSize = pageSizeFor(table);
  let halvings = 0;
  const rows = [];
  let lastRow = null;
  for (;;) {
    const body = pageRequest({ table, order, predicates, after: lastRow, limit: pageSize });
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/offline_export_page`, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 800);
      if (isStatementTimeout(detail)) {
        // A page that is too big is a fact about this dataset and this moment, not a reason to
        // fail the run: halve the page and ask for the same cursor again. The smaller size is kept
        // for the rest of the table, because whatever made this page expensive will still be true
        // on the next one, and the alternative - retrying at the original size every page - turns
        // one slow page into a walk that fails over and over.
        if (pageSize > MIN_PAGE_SIZE && halvings < MAX_PAGE_HALVINGS) {
          const next = Math.max(MIN_PAGE_SIZE, Math.floor(pageSize / 2));
          halvings += 1;
          console.warn(
            `[offline-export] ${table}: statement timeout at ${pageSize} rows per page` +
              `${lastRow ? ` after the row ${JSON.stringify(Object.fromEntries(order.map((entry) => [entry.column, lastRow[entry.column]])))}` : ' on the first page'}` +
              `; halving ${halvings} of ${MAX_PAGE_HALVINGS}, retrying at ${next}`,
          );
          pageSize = next;
          continue;
        }
        throw new Error(
          `Offline export could not page ${table}: statement timeout at ${pageSize} rows per page after ` +
            `${halvings} halving(s), which is the floor this export will go to` +
            `${lastRow ? ` (last row ${JSON.stringify(lastRow)})` : ' (first page)'}: ${detail}`,
        );
      }
      throw new Error(`Offline export failed for ${table} (${response.status}): ${detail}`);
    }
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error(`Offline export returned a non-array for ${table}.`);
    rows.push(...page);
    if (page.length < pageSize) break;
    lastRow = page[page.length - 1];
    const missing = order.filter(({ column }) => lastRow[column] === undefined);
    if (missing.length) {
      throw new Error(
        `Offline export cannot continue ${table}: the order column(s) ${missing.map((entry) => entry.column).join(', ')} are not in the selected columns.`,
      );
    }
  }
  // The size the walk actually settled on, so the per-dataset log line reports what happened rather
  // than what the table's default would have been.
  effectivePageSizes.set(table, pageSize);
  const expected = await exactCount(table, filters);
  if (expected !== null && rows.length !== expected) {
    throw new Error(
      `Offline export walked ${rows.length} rows of ${table} but the table holds ${expected}; refusing to write a short pack.`,
    );
  }
  return rows;
}

const manifestPath = path.join(outputDir, 'manifest.json');
const { previous, previousKidsRows } = await loadPreviousOfflineSnapshot(
  manifestPath,
  path.join(outputDir, 'kids.json'),
);

let blockedKidsRoutes = new Set();
const exported = [];
for (const [dataset, table, ...filters] of datasets) {
  const parentScope = getPublishedParentScope(dataset, exported);
  const walkStartedAt = Date.now();
  let rows = parentScope?.hasParents === false
    ? []
    : await fetchAll(table, parentScope?.filter ? [...filters, parentScope.filter] : filters);
  if (parentScope?.hasParents !== false) {
    // Printed so a completed run reports its own walk time: a page cost measured in the database is
    // not the same claim as a table walked through PostgREST end to end.
    console.log(
      `[offline-export] ${dataset}: ${rows.length} rows from ${table} in ${Date.now() - walkStartedAt} ms (${effectivePageSizes.get(table) ?? pageSizeFor(table)} per page)`,
    );
  }
  // The basmala is a header on the page and must not be inside ayah 1 here either.
  if (dataset === 'ayahs') rows = rows.map(stripLeadingBasmala);
  if (dataset === 'kids') {
    blockedKidsRoutes = getBlockedKidsRoutes(previousKidsRows, rows, previous.routes);
    rows = rows.filter((row) => row && (row.type !== 'story' || row.metadata?.age_appropriate === true));
    rows = rows.map(normalizeKidsAgeBounds);
  }
  const configuredMinimum = minimumRecords[dataset] ?? 0;
  const minimum = isParentScopedOfflineDataset(dataset)
    ? 0
    : resolveOfflineDatasetMinimum(dataset, configuredMinimum, Boolean(serviceRoleKey));
  if (dataset === 'kids' && rows.length < configuredMinimum) {
    console.warn(`[offline-export] Kids has ${rows.length} currently public rows; exporting the verified subset so removed or age-rejected routes are revoked instead of retaining stale offline content.`);
  }
  if (isParentScopedOfflineDataset(dataset) && rows.length < configuredMinimum) {
    console.warn(
      `[offline-export] ${dataset} has ${rows.length} rows after filtering to published parents; exporting the complete public subset instead of retaining hidden child records.`,
    );
  }
  let stale = false;
  let source = 'supabase';

  // Tafsir is a separately curated corpus. The live table may be temporarily
  // empty while the last validated, attributed offline corpus remains intact.
  // Never invent tafsir text or replace a known-good offline corpus with [].
  if (dataset === 'tafsir' && rows.length < minimum) {
    const previousDefinition = previous.datasets?.tafsir;
    const previousPath = typeof previousDefinition?.path === 'string'
      ? previousDefinition.path
      : '';
    if (previousPath !== '/offline-content/v1/tafsir.json' ||
        !Number.isInteger(previousDefinition?.count) ||
        previousDefinition.count < minimum) {
      throw new Error(`Offline export safety check failed for tafsir: live source returned ${rows.length} rows and no complete validated offline corpus is available.`);
    }
    const previousRows = JSON.parse(await readFile(path.join(root, 'public', previousPath.slice(1)), 'utf8'));
    if (!Array.isArray(previousRows) || previousRows.length !== previousDefinition.count || previousRows.length < minimum) {
      throw new Error('The previous offline tafsir corpus failed its integrity check; refusing to publish an incomplete snapshot.');
    }
    rows = previousRows;
    stale = true;
    source = 'previous-validated-snapshot';
    console.warn(`[offline-export] tafsir live table is empty; retaining ${rows.length} previously validated, attributed rows without fabricating content.`);
  }

  if (rows.length < minimum) {
    throw new Error(`Offline export safety check failed for ${dataset}: expected at least ${minimum} rows, received ${rows.length}.`);
  }
  exported.push({ dataset, rows, stale, source });
  console.log(`[offline-export] verified ${dataset}: ${rows.length} (${source})`);
}

const blockedPublishedContentRoutes = getBlockedPublishedContentRoutes(previous.routes, exported);
const blockedRoutes = new Set([...blockedKidsRoutes, ...blockedPublishedContentRoutes]);
const currentKidsRows = exported.find((item) => item.dataset === 'kids')?.rows ?? [];
const currentKidsRoutes = getPublishedKidsRoutes(currentKidsRows);

await mkdir(outputDir, { recursive: true });
const generatedAt = new Date().toISOString();
const stamp = generatedAt.replace(/[-:.TZ]/g, '').slice(0, 14);
const manifest = {
  version: `${stamp.slice(0, 8)}-${stamp}`,
  generatedAt,
  ...(migrations ? { migrations } : {}),
  source: 'Zikr Supabase public-content snapshot; the exporter retains the last validated tafsir corpus only if live quran_tafsir falls below its safety floor',
  licenseNote: 'Quran and hadith records retain source attribution. Editorial records are Zikr content. External audio remains a reference unless the file is explicitly packaged locally.',
  staleDatasets: exported.filter((item) => item.stale).map((item) => item.dataset),
  datasets: {},
  routes: [...new Set([
    ...(Array.isArray(previous.routes) ? previous.routes.filter((route) => !blockedRoutes.has(route)) : []),
    ...currentKidsRoutes,
  ])].sort(),
};

for (const { dataset, rows, stale, source } of exported) {
  const fileName = `${dataset}.json`;
  if (!stale) await writeFile(path.join(outputDir, fileName), `${JSON.stringify(rows)}\n`, 'utf8');
  manifest.datasets[dataset] = {
    path: `/offline-content/v1/${fileName}`,
    count: rows.length,
    source,
    stale,
  };
}
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`[offline-export] Wrote ${Object.keys(manifest.datasets).length} validated datasets; version ${manifest.version}`);
