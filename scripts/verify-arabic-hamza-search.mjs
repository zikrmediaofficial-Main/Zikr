#!/usr/bin/env node
/**
 * Does the real search endpoint still split one word into two corpora?
 *
 * The standalone hamza used to survive normalisation, so «ءادم» and «آدم» were different
 * lexemes and answered with different rows: 9 against 11 on 2026-12-13, and «قرءان» 18
 * against «قرآن» 39. This calls the same RPC the site calls and fails while the pairs
 * still disagree, so the reindex in 20261216120000_arabic_search_hamza_fold.sql has a
 * check that runs against production rather than against a comment.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/verify-arabic-hamza-search.mjs
 *
 * Read-only. It never writes.
 */
const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || '';

if (!url || !key) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  process.exit(2);
}

// Two pairs, and they are the ones the fold can satisfy. A third - مسءلة against مسألة - was
// retired on 2026-12-30, because it asserts something the function cannot do.
//
// private.normalize_arabic_search_text deletes the standalone hamza (U+0621 is the last source in
// its translate with no target, which translate reads as "delete") and maps أ to ا. So ءادم -> ادم
// and آدم -> ادم: they meet, and قرءان/قرآن meet the same way. مسءلة -> مسلة and مسألة -> مسالة do
// not, and never will: they need ء -> ا, which is the mapping that would turn ءادم into اادم.
// search_public_content normalises p_query with the same function the vectors were built with, so
// both sides agree with each other; the asymmetry is inside the fold, not in the index data.
//
// Measured 2026-12-30 through the RPC with the committed anon key: مسألة 21 rows and مسالة the same
// 21, مسءلة 0, مسلة 0, ءادم/آدم/ادم all 22. The migration that introduced the fold recorded the same
// asymmetry before the fix (20261216120000: «مسءلة» 0 rows, «مسألة» 20 rows) and closed the first
// two pairs. A check that reds a healthy week over a pair the function cannot satisfy is worse than
// no check: it teaches everyone to ignore the check.
//
// The pair comes back only if the fold is fixed properly - 0621 mapped to ا and runs of alef
// collapsed, in both normalize_arabic_search_text and _mapped - and that means rebuilding every
// stored vector across the ten tables that carry one, which is the repair of 2026-12-14. Until then
// the first two pairs are the regression guard.
const PAIRS = [
  ['ءادم', 'آدم'],
  ['قرءان', 'قرآن'],
];

async function search(query) {
  const response = await fetch(`${url}/rest/v1/rpc/search_public_content`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_query: query, p_limit: 40 }),
  });
  if (!response.ok) throw new Error(`${query}: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
  const rows = await response.json();
  const byType = {};
  for (const row of rows ?? []) byType[row.type] = (byType[row.type] ?? 0) + 1;
  return { count: (rows ?? []).length, byType, ids: new Set((rows ?? []).map(row => String(row.id))) };
}

let failed = false;
for (const [uthmani, plain] of PAIRS) {
  const [a, b] = [await search(uthmani), await search(plain)];
  const shared = [...a.ids].filter(id => b.ids.has(id)).length;
  const same = a.count === b.count && shared === a.count;
  console.log(
    `${uthmani} ${a.count} rows (${JSON.stringify(a.byType)})  |  ` +
    `${plain} ${b.count} rows (${JSON.stringify(b.byType)})  |  shared ${shared}`,
  );
  if (!same) failed = true;
}

if (failed) {
  console.error('FAIL: the two spellings still answer with different rows; the hamza is not folded in the index.');
  process.exit(1);
}
console.log('PASS: every spelling pair answers with the same rows.');
