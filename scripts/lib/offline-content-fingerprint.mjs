/**
 * What the pack would contain, read without walking it.
 *
 * The snapshot refresh walks every exported table through PostgREST page by page, and each page
 * returns whole rows because offline_export_page ignores `select`. One pass is ~200 MB of shared
 * block reads; on 19 December the lanes dispatched it 25 times in a day and spent the database's
 * disk-IO budget re-reading a corpus that had barely changed.
 *
 * A row count and a newest updated_at per table answer the only question the walk is asked - "is
 * there anything new" - in one small request per table. The digest of those two numbers is what the
 * next run compares against, and when it matches the run says so and skips the walk. A pass not made
 * costs nothing at all, which is why this comes before making a pass cheaper.
 */
import { createHash } from "node:crypto";

/** The tables the pack carries and the predicate each one is exported with. */
export function fingerprintTargets(datasets) {
  return datasets.map(([dataset, table, ...filters]) => ({
    dataset,
    table,
    filters: filters.filter((filter) => !filter.startsWith("select=") && !filter.startsWith("order=")),
  }));
}

async function headCount(supabaseUrl, apiKey, table, filters) {
  const params = new URLSearchParams();
  for (const filter of filters) {
    const index = filter.indexOf("=");
    params.append(filter.slice(0, index), filter.slice(index + 1));
  }
  const response = await fetch(`${supabaseUrl}/rest/v1/${table}?${params}`, {
    method: "HEAD",
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      Prefer: "count=exact",
      Range: "0-0",
    },
  });
  if (!response.ok) {
    throw new Error(`Fingerprint count for ${table} answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
  const range = response.headers.get("content-range") ?? "";
  const total = Number(range.split("/")[1]);
  // A count that cannot be read is not permission to skip: an unknown fingerprint means walk.
  return Number.isFinite(total) ? total : null;
}

async function newestUpdatedAt(supabaseUrl, apiKey, table, filters) {
  const params = new URLSearchParams();
  for (const filter of filters) {
    const index = filter.indexOf("=");
    params.append(filter.slice(0, index), filter.slice(index + 1));
  }
  params.append("select", "updated_at");
  params.append("order", "updated_at.desc");
  params.append("limit", "1");
  const response = await fetch(`${supabaseUrl}/rest/v1/${table}?${params}`, {
    headers: { apikey: apiKey, Authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) {
    throw new Error(`Fingerprint newest row for ${table} answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
  const rows = await response.json();
  return Array.isArray(rows) && rows[0]?.updated_at ? String(rows[0].updated_at) : null;
}

/**
 * One digest over every table's row count and newest updated_at.
 *
 * A table whose count or newest row cannot be read produces a fingerprint with an explicit null and
 * a `complete: false` flag: an incomplete fingerprint must never equal a stored one, so a failed read
 * can only ever cause the walk to run, never to be skipped.
 */
export async function computeContentFingerprint({ supabaseUrl, apiKey, targets }) {
  const perTable = {};
  let complete = true;
  for (const target of targets) {
    // A fingerprint read that fails is a reason to WALK, never a reason to fail the export: the walk
    // has its own guards (assertPackComplete, the size ceilings) and they decide whether a pack may
    // be written. Swallowing the error here only removes the shortcut.
    let count = null;
    let newest = null;
    try {
      [count, newest] = await Promise.all([
        headCount(supabaseUrl, apiKey, target.table, target.filters),
        newestUpdatedAt(supabaseUrl, apiKey, target.table, target.filters),
      ]);
    } catch (error) {
      console.warn(`[offline-export] fingerprint read failed for ${target.table}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (count === null || newest === null) complete = false;
    perTable[target.dataset] = { table: target.table, count, newestUpdatedAt: newest };
  }
  const digest = createHash("sha256").update(JSON.stringify(perTable)).digest("hex");
  return { digest, complete, perTable };
}

/** A stored fingerprint may only match a fresh, complete one. */
export function fingerprintMatches(previousFingerprint, currentFingerprint) {
  if (!currentFingerprint?.complete) return false;
  if (!previousFingerprint?.complete) return false;
  if (typeof previousFingerprint.digest !== "string" || !previousFingerprint.digest) return false;
  return previousFingerprint.digest === currentFingerprint.digest;
}

/** The sentence a skipped run prints, so a skip can never look like a failure. */
export function describeFingerprintDecision({ matched, previousFingerprint, currentFingerprint }) {
  const digest = currentFingerprint.digest.slice(0, 12);
  const tables = Object.keys(currentFingerprint.perTable).length;
  if (matched) {
    return `[offline-export] SKIPPED: the content fingerprint matches the last snapshot (${digest}, ${tables} tables, complete=${currentFingerprint.complete}). Nothing has changed, so the walk was not run.`;
  }
  const before = previousFingerprint?.digest ? previousFingerprint.digest.slice(0, 12) : "none";
  return `[offline-export] WALKING: the content fingerprint changed (stored ${before} -> now ${digest}, ${tables} tables, complete=${currentFingerprint.complete}).`;
}
