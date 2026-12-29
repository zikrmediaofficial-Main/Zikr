#!/usr/bin/env node
/**
 * ZIKR — free-tier guards.
 *
 * Every check here exists because that exact defect already cost the project something
 * real. The free plan is not a budget you notice spending: it is a cliff, and the site has
 * already gone over it once (Error 1027 for a day, 9 and 10 December). A fix that is not
 * guarded comes back with the next feature, so each cause below is pinned to a check that
 * fails a pull request.
 *
 * The four causes, and the cost each one already paid:
 *
 *  1. per-row writes     36,150 single-row PATCHes rewrote the hadith corpus one row at a
 *                        time: 678 MB of WAL for rows whose 4 KB cost 13.9 KB because every
 *                        update maintains all eight indexes. (#137)
 *  2. time-based          a fetch-level `revalidate` sets the route's revalidate, and an ISR
 *     revalidate         route is generated on demand instead of pre-populated at build, so
 *                        every page view became a Worker invocation at 12.58 ms p50 CPU
 *                        against a 10 ms ceiling. (#139)
 *  3. dead indexes        a GIN index on a column no code queries is written on every row
 *                        change and never read: 20 MB of index maintenance per corpus pass.
 *                        (#137)
 *  4. a hot query with    the book page sorted a whole book on every page of the pagination:
 *     no index           694 calls, 659 ms mean, 49,180 temp blocks spilled. (#137)
 *
 * Usage:
 *   node scripts/verify-free-tier-guards.mjs
 *   node scripts/verify-free-tier-guards.mjs --json
 *
 * It reads the repository only. Nothing here touches a database, a network or a deployment.
 *
 * Existing violations are a ratchet, not a pass. config/free-tier-guards.json records how many
 * each file has today, with a reason, and this script fails when a file goes over its number.
 * Lowering a number is always safe; raising one needs the reason written down next to it, so a
 * new regression cannot slip in as "another one of those". `cost-guard: allow-<check>` on a line
 * is the per-line form of the same thing.
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const asJson = process.argv.includes('--json');
const failures = [];
const notes = [];

const fail = (check, message) => failures.push({ check, message });
const note = (message) => notes.push(message);

const BASELINE_FILE = 'config/free-tier-guards.json';
const baseline = existsSync(join(root, BASELINE_FILE))
  ? JSON.parse(readFileSync(join(root, BASELINE_FILE), 'utf8'))
  : { perRowWrites: {}, timeBasedRevalidate: {}, reasons: {} };

/**
 * Ratchet: a file may hold at most the number of violations recorded for it. A number that goes
 * down is always fine and the file asks you to tighten it; a number that goes up fails, unless
 * the reason is written down, so a new regression cannot arrive as "one more of those".
 */
function ratchet(group, file, found) {
  const max = baseline[group]?.[file] ?? 0;
  const reason = baseline.reasons?.[file] ?? null;
  if (found > max) return { over: found - max, max, reason };
  if (found < max) note(`${group}: ${file} now has ${found} of ${max}; lower it in ${BASELINE_FILE}`);
  return { over: 0, max, reason };
}

// ---------------------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------------------

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', '.open-next', 'dist', 'build', 'coverage', 'android', 'ios']);

function walk(dir, out = []) {
  const absolute = join(root, dir);
  if (!existsSync(absolute)) return out;
  for (const entry of readdirSync(absolute)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(absolute, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) walk(join(dir, entry), out);
    else out.push(relative(root, full).split(sep).join('/'));
  }
  return out;
}

const read = (file) => readFileSync(join(root, file), 'utf8');
const isSource = (file) => /\.(mjs|cjs|js|ts|tsx)$/.test(file);
const isTest = (file) => /(^|\/)(tests?|__tests__)\//.test(file) || /\.test\.[a-z]+$/.test(file);

/** A line carries an explicit exception for this check. */
function allowedAt(lines, index, check) {
  const marker = `cost-guard: allow-${check}`;
  const line = lines[index] ?? '';
  const previous = index > 0 ? lines[index - 1] : '';
  return line.includes(marker) || previous.includes(marker);
}

// ---------------------------------------------------------------------------------------
// Check 1 — no single-row mutation addressed by id inside a loop over rows
//
// The shape that produced 678 MB of WAL. A batched write (`id=in.(...)`, one statement per
// distinct value) is fine and is what the fixed pass does; what is forbidden is one request
// per row, which is what `id=eq.${row.id}` inside a loop means by construction.
// ---------------------------------------------------------------------------------------

const MUTATION_MARKERS = [
  'method: "PATCH"',
  "method: 'PATCH'",
  'method: "POST"',
  "method: 'POST'",
  'method: "DELETE"',
  "method: 'DELETE'",
  'method: "PUT"',
  "method: 'PUT'",
  'supabasePatch(',
  'supabasePost(',
  'supabaseDelete(',
  'supabaseUpsert(',
];

const LOOP_PATTERNS = [
  /for\s*\(\s*(?:const|let|var)\s+[A-Za-z_$][\w$]*\s+of\s+/,
  /for\s*\(\s*(?:const|let|var)\s+[A-Za-z_$][\w$]*\s+in\s+/,
  // A cursor drained by a fixed pool of workers is still one write per row: this is the exact
  // shape the corpus pass used, eight async workers sharing an index over the same row list.
  /for\s*\(\s*;\s*;\s*\)/,
  /while\s*\(/,
  /\.forEach\s*\(\s*(?:async\s*)?\(?/,
  /\.map\s*\(\s*async\s*\(?/,
];

/** True when the mutation on this line addresses exactly one row by id. */
function targetsSingleRowById(line) {
  return /id=eq\./.test(line) || /\.eq\(\s*["']id["']/.test(line);
}

function loopBodyEnd(lines, startIndex) {
  let depth = 0;
  let opened = false;
  for (let index = startIndex; index < lines.length; index += 1) {
    const line = lines[index];
    for (const character of line) {
      if (character === '{') {
        depth += 1;
        opened = true;
      } else if (character === '}') {
        depth -= 1;
      }
    }
    if (opened && depth <= 0) return index;
    // A one-line arrow body without braces (rare for a mutation) ends at the semicolon.
    if (!opened && index > startIndex) return index;
  }
  return lines.length - 1;
}

function collectPerRowWrites() {
  const files = [...walk('scripts'), ...walk('supabase/functions'), ...walk('src/features')].filter(
    (file) => isSource(file) && !isTest(file),
  );
  const hits = new Map();
  for (const file of files) {
    const lines = read(file).split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      if (!LOOP_PATTERNS.some((pattern) => pattern.test(lines[index]))) continue;
      const end = loopBodyEnd(lines, index);
      for (let cursor = index; cursor <= end; cursor += 1) {
        const body = lines[cursor];
        if (!MUTATION_MARKERS.some((marker) => body.includes(marker))) continue;
        if (!targetsSingleRowById(body)) continue;
        if (allowedAt(lines, cursor, 'per-row-write')) continue;
        const list = hits.get(file) ?? [];
        if (!list.some((hit) => hit.line === cursor + 1)) list.push({ line: cursor + 1, text: body.trim().slice(0, 90) });
        hits.set(file, list);
      }
    }
  }
  return hits;
}

function checkPerRowMutations() {
  for (const [file, list] of collectPerRowWrites()) {
    const { over, max, reason } = ratchet('perRowWrites', file, list.length);
    if (over > 0) {
      const worst = list[list.length - 1];
      fail(
        'no-per-row-writes',
        `${file}:${worst.line} writes one row per iteration inside a loop (${worst.text}). This file now has ${list.length}, ` +
          `the baseline allows ${max}${reason ? ` ("${reason}")` : ''}. Group the rows by the value they are being given and send ` +
          'one statement per group, or address the set with id=in.(...). The corpus pass this replaces was 36,150 statements and 678 MB of WAL.',
      );
    } else if (list.length > 0) {
      note(`no-per-row-writes: ${file} keeps ${list.length} baselined per-row write(s)${reason ? ` - ${reason}` : ''}`);
    }
  }
}

// ---------------------------------------------------------------------------------------
// Check 2 - no time-based revalidate on a public read
//
// A fetch-level revalidate sets the route's revalidate. On this deployment the incremental
// cache is the read-only static-asset cache, so an ISR route can never store a fresh copy:
// the render is thrown away and the next visitor pays for it again. It also stops the route
// from being pre-populated at build, which is what keeps page views off the Worker.
// ---------------------------------------------------------------------------------------

const PUBLIC_READ_ROOTS = ['src/features', 'src/app'];
const NOT_PUBLIC = ['/admin/', '/api/', '/auth/'];

// A page that requires a signed-in user is not a public read. Its HTML is one person's, so it
// cannot be cached for everyone and force-dynamic is the correct answer rather than a cost. The
// two shapes below are how every authenticated page in this repo says so: it sends a signed-out
// visitor to the login route, or it reads the current profile or the current user's settings
// before rendering. Detected from the source, so a new signed-in page does not have to be added
// to a list here to be counted correctly.
/**
 * The forms a sign-in gate is written in.
 *
 * A page is public unless one of these appears in it, and "public" is what makes a force-dynamic or
 * a time-based revalidate a cost rather than the only correct answer. So this list is not a list of
 * pages: it is the set of shapes this repository's gates are allowed to take.
 *
 * If you write a gate in a shape that is not here, add the shape to this list. Do not add the page
 * to a baseline and do not exclude it - both of those leave the guard unable to see the next page
 * written the same way, and the failure it produces is a red gate on a page that is correct. That
 * teaches the next person that the guard is wrong, which costs more than the guard is worth.
 *
 * Recognising by literal is why the computed form below had to be added by hand: the first gate
 * written as `redirect(loginHrefFor(...))` matched nothing, and a correct page was told to stop
 * being dynamic. The general shape - a href assigned to a variable and then redirected - is not
 * covered here yet; if it starts appearing, this is where it goes.
 */
const AUTH_REQUIRED_MARKERS = [
  'redirect("/auth/login',
  "redirect('/auth/login",
  'auth/login?next=',
  'getCurrentProfileData(',
  'getCurrentSettings(',
  'requireAdminPermission(',
  // The computed form of the same gate. A page that sends an unauthenticated visitor to sign in
  // writes `redirect(loginHrefFor(...))`, because the path to come back to is the one it is on -
  // which is a string no literal marker can match. Reading it as a public page is how a page that
  // cannot possibly prerender gets told to stop being dynamic, and the fix for that is to teach
  // this list the shape, not to baseline the page.
  'redirect(loginHrefFor(',
];

function requiresAuth(file, depth = 0) {
  if (!isSource(file) || depth > 2) return false;
  const source = read(file);
  if (AUTH_REQUIRED_MARKERS.some((marker) => source.includes(marker))) return true;
  // The English routes are generated wrappers that re-export their Arabic page, so the
  // requirement lives one import away. Follow it rather than duplicating the list in every
  // generated file.
  const wrapped = source.match(/from ["']@\/app\/\(ar\)\/([^"']+)["']/);
  if (!wrapped) return false;
  const imported = wrapped[1].replace(/\/$/, '');
  const target = imported.endsWith('/page')
    ? `src/app/(ar)/${imported}.tsx`
    : `src/app/(ar)/${imported}/page.tsx`;
  if (!existsSync(target)) return false;
  return requiresAuth(target, depth + 1);
}

function isPublicSource(file) {
  if (!isSource(file) || isTest(file)) return false;
  // A route handler is an endpoint, not a page: it never prerenders, so asking it to be dynamic
  // is the correct answer rather than a cost.
  if (/\/route\.(ts|tsx|js)$/.test(file)) return false;
  if (file.includes('/features/admin/')) return false;
  if (NOT_PUBLIC.some((segment) => file.includes(segment))) return false;
  return !requiresAuth(file);
}

function collectRevalidates() {
  const files = PUBLIC_READ_ROOTS.flatMap((dir) => walk(dir)).filter(isPublicSource);
  const hits = new Map();
  for (const file of files) {
    const lines = read(file).split('\n');
    lines.forEach((line, index) => {
      const fetchRevalidate = /next\s*:\s*\{[^}]*\brevalidate\s*:\s*[1-9]\d*/.test(line);
      const routeRevalidate = /export\s+const\s+revalidate\s*=\s*[1-9]\d*/.test(line);
      const dynamic = /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/.test(line);
      if (!fetchRevalidate && !routeRevalidate && !dynamic) return;
      if (allowedAt(lines, index, 'revalidate')) return;
      const list = hits.get(file) ?? [];
      list.push({ line: index + 1, text: line.trim().slice(0, 90), dynamic });
      hits.set(file, list);
    });
  }
  return hits;
}

function checkTimeBasedRevalidate() {
  for (const [file, list] of collectRevalidates()) {
    const { over, max, reason } = ratchet('timeBasedRevalidate', file, list.length);
    if (over > 0) {
      const worst = list[list.length - 1];
      fail(
        'no-time-based-revalidate',
        `${file}:${worst.line} asks for a time-based ${worst.dynamic ? 'dynamic render' : 'revalidate'} on a public read ` +
          `(${worst.text}). This file now has ${list.length}, the baseline allows ${max}${reason ? ` ("${reason}")` : ''}. ` +
          'On this deployment that makes the route ISR instead of pre-populated: every page view becomes a Worker invocation at ' +
          '12.58 ms p50 CPU against the 10 ms free ceiling. Drop the time-based revalidate and let the deploy and the tags carry the change.',
      );
    } else if (list.length > 0) {
      note(`no-time-based-revalidate: ${file} keeps ${list.length} baselined${reason ? ` - ${reason}` : ''}`);
    }
  }
}

// ---------------------------------------------------------------------------------------
// Check 3 — no index whose column no code reads
//
// The index is maintained on every insert and update whether or not a query can use it, and
// on this table that is the difference between a corpus pass costing minutes and costing an
// hour of disk budget. An index whose leading column appears nowhere in the source is a
// write cost with no reader.
// ---------------------------------------------------------------------------------------

/**
 * Indexes that are deliberately kept without a source-level reader, each with the reason.
 * Adding a line here is the explicit way to keep one; a silent keep is not possible.
 */
const DEAD_INDEX_ALLOWLIST = new Map([
  // Postgres needs this one to enforce the constraint, not to serve a query.
  ['_pkey', 'primary key'],
  ['_key', 'unique constraint'],
  ['_unique', 'unique constraint'],
  // Foreign-key supporting indexes: the planner uses them for cascades and deletes.
  ['_fkey', 'foreign key support'],
]);

function migrationFiles() {
  const dir = join(root, 'supabase/migrations');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((file) => `supabase/migrations/${file}`);
}

function checkDeadIndexes() {
  const files = migrationFiles();
  if (files.length === 0) {
    note('dead-index: no supabase/migrations directory, skipped');
    return;
  }

  const created = new Map(); // index name -> { table, column }
  const dropped = new Set();

  for (const file of files) {
    const sql = read(file);
    const createPattern = /create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?([a-z0-9_]+)\s+on\s+(?:public\.)?([a-z0-9_]+)\s*(?:using\s+([a-z0-9_]+)\s*)?\(([^)]*)\)/gi;
    let match;
    while ((match = createPattern.exec(sql)) !== null) {
      const [, name, table, , columns] = match;
      const first = columns
        .split(',')[0]
        .replace(/\b(asc|desc|text_pattern_ops|nulls\s+\w+)\b/gi, '')
        .replace(/[()]/g, ' ')
        .trim()
        .split(/\s+/)[0]
        .replace(/"/g, '');
      created.set(name.toLowerCase(), { table: table.toLowerCase(), column: first.toLowerCase(), file });
    }
    const dropPattern = /drop\s+index\s+(?:concurrently\s+)?(?:if\s+exists\s+)?(?:public\.)?([a-z0-9_]+)/gi;
    while ((match = dropPattern.exec(sql)) !== null) dropped.add(match[1].toLowerCase());
  }

  const sourceFiles = [...walk('src'), ...walk('supabase/functions'), ...walk('scripts')].filter(
    (file) => isSource(file) && !file.endsWith('verify-free-tier-guards.mjs'),
  );
  // A reader can also live in SQL: a function body, a view, a policy. Read those too, but with
  // the index definitions themselves stripped out, or every index would vouch for itself.
  const sqlReaders = files
    .map((file) => read(file).replace(/create\s+(?:unique\s+)?index[^;]*;/gi, ' ').replace(/drop\s+index[^;]*;/gi, ' '))
    .join('\n');
  const corpus = `${sourceFiles.map((file) => read(file)).join('\n')}\n${sqlReaders}`;

  for (const [name, { table, column, file }] of created) {
    if (dropped.has(name)) continue;
    const allowlisted = [...DEAD_INDEX_ALLOWLIST.entries()].find(([suffix]) => name.endsWith(suffix));
    if (allowlisted) continue;
    if (!/^[a-z_][a-z0-9_]*$/.test(column) || column.length < 4) continue;
    const reader = new RegExp(`\\b${column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
    if (reader.test(corpus)) continue;
    fail(
      'no-dead-indexes',
      `${file} creates index ${name} on ${table}(${column}), and no source file names that column. ` +
        'The index is written on every row change and no query can read it. Drop it in a migration, or, if a ' +
        'function in SQL reads it, add the reason to DEAD_INDEX_ALLOWLIST in scripts/verify-free-tier-guards.mjs.',
    );
  }
}

// ---------------------------------------------------------------------------------------
// Check 3b - a public read that asks for every column
//
// Measured on production, one page of the videos list is 49,695 bytes with the metadata column
// and 7,313 without it: 85% of the bytes were a JSON blob the list never renders. A prophet row
// with select=* is 15,202 bytes against 429 for the columns the page uses. Supabase's free plan
// allows 5 GB of egress a month, and this is where most of it goes.
// ---------------------------------------------------------------------------------------

function collectSelectStar() {
  const files = PUBLIC_READ_ROOTS.flatMap((dir) => walk(dir)).filter(isPublicSource);
  const hits = new Map();
  for (const file of files) {
    const lines = read(file).split('\n');
    lines.forEach((line, index) => {
      if (!/rest\/v1\/[a-z_]+\?[^"'`]*select=\*/.test(line)) return;
      if (allowedAt(lines, index, 'select-star')) return;
      const list = hits.get(file) ?? [];
      list.push({ line: index + 1, text: line.trim().slice(0, 90) });
      hits.set(file, list);
    });
  }
  return hits;
}

function checkSelectStar() {
  for (const [file, list] of collectSelectStar()) {
    const { over, max, reason } = ratchet('selectStar', file, list.length);
    if (over > 0) {
      const worst = list[list.length - 1];
      fail(
        'no-select-star',
        `${file}:${worst.line} reads every column on a public path (${worst.text}). This file now has ${list.length}, the baseline ` +
          `allows ${max}${reason ? ` ("${reason}")` : ''}. Name the columns the page renders: on the videos list the metadata column ` +
          'alone is 42 KB of a 50 KB response, and Supabase free egress is 5 GB a month.',
      );
    } else if (list.length > 0) {
      note(`no-select-star: ${file} keeps ${list.length} baselined select=*${reason ? ` - ${reason}` : ''}`);
    }
  }
}

// ---------------------------------------------------------------------------------------
// Check 4 — the index a measured hot query needs still exists
//
// Each line below was a measured defect, not a preference. The check reads the final state of
// the migration chain, so a later migration that drops or renames the index fails here.
// ---------------------------------------------------------------------------------------

const REQUIRED_INDEXES = [
  {
    index: 'hadiths_book_published_id_idx',
    reason:
      'the book page reads one book\'s published rows ORDER BY id with LIMIT/OFFSET; without this index it sorted the whole book on every page (694 calls, 659 ms mean, 49,180 temp blocks)',
  },
];

function checkRequiredIndexes() {
  const files = migrationFiles();
  if (files.length === 0) return;
  const finalState = new Map();
  for (const file of files) {
    const sql = read(file);
    const createPattern = /create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?([a-z0-9_]+)\s+on\s+([^\n]+)/gi;
    let match;
    while ((match = createPattern.exec(sql)) !== null) finalState.set(match[1].toLowerCase(), sql.slice(match.index, match.index + 400));
    const dropPattern = /drop\s+index\s+(?:concurrently\s+)?(?:if\s+exists\s+)?(?:public\.)?([a-z0-9_]+)/gi;
    while ((match = dropPattern.exec(sql)) !== null) finalState.delete(match[1].toLowerCase());
  }
  for (const { index, reason } of REQUIRED_INDEXES) {
    if (finalState.has(index)) continue;
    fail(
      'hot-query-index-contract',
      `the migration chain no longer creates ${index}: ${reason}. Restore it, or change this contract with the measurement that justifies it.`,
    );
  }
}

// ---------------------------------------------------------------------------------------
// Check 5 — the build still pre-populates pages, and the asset count stays under the cap
//
// Cloudflare's free plan gives a Worker 20,000 asset files. The build writes every prerendered
// page twice (<path>.html and <path>/index.html) so the asset layer can answer it without a
// Worker invocation, which means this count moves twice as fast as the route count.
// Only runs when a build exists; a PR that does not build skips it.
// ---------------------------------------------------------------------------------------

const ASSET_FILE_CAP = 20000;
const ASSET_FILE_WARN = 15000;
const PRERENDER_FLOOR = 8;

function checkAssetBudget() {
  const assets = join(root, '.open-next/assets');
  if (!existsSync(assets)) {
    note('asset-budget: no .open-next/assets in this checkout, skipped');
    return;
  }
  let files = 0;
  let html = 0;
  const stack = [assets];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current)) {
      const full = join(current, entry);
      if (statSync(full).isDirectory()) stack.push(full);
      else {
        files += 1;
        if (entry.endsWith('.html')) html += 1;
      }
    }
  }
  if (files >= ASSET_FILE_CAP) {
    fail(
      'asset-budget',
      `${files} files in .open-next/assets is at or over the ${ASSET_FILE_CAP} file limit a Worker has on the free plan. ` +
        'The upload will fail, not degrade. Reduce what the build emits before adding routes.',
    );
  } else if (files >= ASSET_FILE_WARN) {
    note(`asset-budget: ${files} of ${ASSET_FILE_CAP} asset files used (warning line ${ASSET_FILE_WARN})`);
  }
  // Only a handful of hand-written pages (offline, data-deletion, the google verifiers)
  // land in assets. The pages the build pre-populates live in the adapter's incremental
  // cache under .open-next/cache, one entry per page, and in server-functions. Counting
  // assets alone reports 4 on a build that pre-populated 1,794 pages, which is how this
  // floor came to block every deploy. Count every place the build puts a page and floor
  // on the largest single store, so a page present in two trees still counts once.
  function countFiles(start, predicate) {
    if (!existsSync(start)) return 0;
    let total = 0;
    const pending = [start];
    while (pending.length > 0) {
      const current = pending.pop();
      for (const entry of readdirSync(current)) {
        const full = join(current, entry);
        if (statSync(full).isDirectory()) pending.push(full);
        else if (predicate(entry)) total += 1;
      }
    }
    return total;
  }
  const cacheEntries = countFiles(join(root, '.open-next/cache'), name => name.endsWith('.cache'));
  const serverHtml = countFiles(join(root, '.open-next/server-functions'), name => name.endsWith('.html'));
  const prerendered = Math.max(html, cacheEntries, serverHtml);
  note(`prerender-floor: assets ${html}, incremental cache ${cacheEntries}, server functions ${serverHtml}; counted ${prerendered}`);
  if (prerendered < PRERENDER_FLOOR) {
    fail(
      'prerender-floor',
      `only ${prerendered} prerendered pages are in the build (floor ${PRERENDER_FLOOR}). A route that stops being ` +
        'pre-populated at build is rendered on every page view instead, which is a Worker invocation and a database ' +
        'query per visitor. Find the fetch that now asks for a revalidate.',
    );
  }
  note(`asset-budget: ${files} files, ${html} prerendered html`);
}

// ---------------------------------------------------------------------------------------

const COLLECTORS = { perRowWrites: collectPerRowWrites, timeBasedRevalidate: collectRevalidates, selectStar: collectSelectStar };

if (process.argv.includes('--write-baseline')) {
  // Maintenance path: record what each file has today. Reasons already written are kept; the
  // default reason says the truth, that the entry predates the guard and still needs its fix.
  const recorded = {
    why: {
      perRowWrites:
        'One row written per loop iteration. Batch by the value being written, or address the set with id=in.(...).',
      timeBasedRevalidate:
        'A time-based revalidate (or force-dynamic) on a public read stops the route being pre-populated and makes every page view a Worker invocation. #139 removed these from the settings, article and video reads; the rest are the remaining backlog.',
      selectStar:
        'A public read asking for every column. Measured on production: the videos list is 49,695 bytes with metadata and 7,313 without; a prophet row is 15,202 bytes with select=* and 429 with the columns the page uses. Supabase free egress is 5 GB a month.',
    },
    perRowWrites: {},
    timeBasedRevalidate: {},
    selectStar: {},
    reasons: { ...(baseline.reasons ?? {}) },
  };
  for (const [group, collect] of Object.entries(COLLECTORS)) {
    for (const [file, list] of collect()) recorded[group][file] = list.length;
  }
  if (!recorded.reasons['scripts/jobs/delete-cloudinary-assets.mjs']) {
    recorded.reasons['scripts/jobs/delete-cloudinary-assets.mjs'] =
      'Manual, human-triggered cleanup: a few catalog rows per deleted asset, not a corpus pass.';
  }
  writeFileSync(join(root, BASELINE_FILE), `${JSON.stringify(recorded, null, 2)}\n`);
  console.log(`baseline written to ${BASELINE_FILE}`);
  process.exit(0);
}

checkPerRowMutations();
checkTimeBasedRevalidate();
checkSelectStar();
checkDeadIndexes();
checkRequiredIndexes();
checkAssetBudget();

const report = {
  ok: failures.length === 0,
  checks: ['no-per-row-writes', 'no-time-based-revalidate', 'no-select-star', 'no-dead-indexes', 'hot-query-index-contract', 'asset-budget', 'prerender-floor'],
  failures,
  notes,
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const message of notes) console.log(`note: ${message}`);
  for (const { check, message } of failures) console.error(`FAIL [${check}] ${message}`);
  if (failures.length === 0) console.log(`free-tier guards passed (${report.checks.length} checks)`);
}

if (failures.length > 0) process.exit(1);
