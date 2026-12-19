#!/usr/bin/env node
/**
 * The independent check that runs in CI, after the export and before a pull request is opened.
 *
 * The exporter has its own guards (scripts/lib/offline-export-guards.mjs) and they run inside it.
 * This exists because a guard inside the thing it guards is only as good as that run: if the
 * exporter is skipped, or a step is reordered, or the pack is edited by hand in the branch, nothing
 * has checked the files that would be committed. So this reads the committed files themselves and
 * asks three questions the deploy will otherwise ask by failing:
 *
 *   1. is any single file larger than this repository ships (20 MiB, under the platform's 25 MiB)?
 *   2. does every dataset file hold exactly the number of rows the manifest claims for it?
 *   3. do the scripture datasets hold as many rows as the database has published rows?
 *
 * Question 3 is the one that would have caught the 2,964-row pack. It is deliberately narrow: the
 * three scripture corpora, with the exact predicates the exporter uses, because those are the ones
 * where a short pack is a content defect rather than a smaller download.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { assertDatasetWithinSizeCeiling, assertPackComplete } from "./lib/offline-export-guards.mjs";

const PACK_DIR = "public/offline-content/v1";
const manifest = JSON.parse(readFileSync(join(PACK_DIR, "manifest.json"), "utf8"));

let failures = 0;
const fail = (message) => {
  failures += 1;
  console.error(`::error::${message}`);
};

// 1. Size, for every file in the pack, manifest or not.
for (const file of readdirSync(PACK_DIR).filter((name) => name.endsWith(".json"))) {
  try {
    assertDatasetWithinSizeCeiling(file, statSync(join(PACK_DIR, file)).size);
  } catch (error) {
    fail(error.message);
  }
}

// 2. Manifest count against the rows actually in the file.
//
// The file is where the manifest says it is, not where its dataset name suggests: the hadith corpus
// ships as hadith/<slug>.json, so `${dataset}.json` looked for hadith_abudawud.json and the guard
// crashed with ENOENT on the first split pack it ever saw. A guard that cannot find the file has to
// read the manifest's own path.
for (const [dataset, definition] of Object.entries(manifest.datasets ?? {})) {
  const relative = typeof definition?.path === 'string' ? definition.path.replace(/^\/offline-content\/v1\//, '') : `${dataset}.json`;
  const rows = JSON.parse(readFileSync(join(PACK_DIR, relative), "utf8"));
  if (!Array.isArray(rows)) {
    fail(`${dataset}.json is not an array`);
    continue;
  }
  if (rows.length !== definition.count) {
    fail(`${dataset}.json holds ${rows.length} rows but the manifest claims ${definition.count}`);
  }
}

// 2b. No orphan DATASET file: a file the previous manifest declared and the current one does not
// must not still be in the pack. That is hadith.json sitting beside the nine book files - the corpus
// twice in one pack, paid for by every reader who downloads it. Files the exporter does not own
// (kids_level_catalog.json lives in this directory and the app reads it) are not datasets and are
// not judged here; the exporter's prune is scoped to what the previous manifest declared for the
// same reason.
const DATASET_FILE = /^[a-z0-9_]+\.json$/;
for (const entry of readdirSync(PACK_DIR, { withFileTypes: true })) {
  if (!entry.isFile() || entry.name === 'manifest.json' || !DATASET_FILE.test(entry.name)) continue;
  const declared = Object.values(manifest.datasets ?? {}).some(
    definition => definition?.path === `/offline-content/v1/${entry.name}`,
  );
  const isKnownNonDataset = entry.name === 'kids_level_catalog.json';
  if (!declared && !isKnownNonDataset) {
    fail(`${entry.name} looks like a dataset file but no dataset in the manifest carries it`);
  }
}

// 3. Published row counts, read from the database the pack claims to be a snapshot of.
const SUPABASE_URL = process.env.SUPABASE_URL || "https://zqtssvlvmkzeeyqghqfk.supabase.co";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "";

// hadith is split one file per book (see scripts/lib/offline-pack-split.mjs), so its completeness
// question is asked of the SUM of the book files rather than of one entry that no longer exists.
const HADITH_DATASET = "hadith";
const SCRIPTURE = [
  [HADITH_DATASET, "hadiths", ["published=eq.true"]],
  ["battles", "battles", ["published=eq.true"]],
  ["prophets", "prophets", ["published=eq.true"]],
];

if (!KEY) {
  // Not a pass: the completeness question is the one this step exists for, and an unreadable
  // database must be loud rather than skipped.
  fail("SUPABASE_SERVICE_ROLE_KEY is not set, so the published row counts cannot be read and completeness cannot be checked");
} else {
  for (const [dataset, table, filters] of SCRIPTURE) {
    const params = new URLSearchParams();
    for (const filter of filters) {
      const index = filter.indexOf("=");
      params.append(filter.slice(0, index), filter.slice(index + 1));
    }
    let expected = null;
    try {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, {
        method: "HEAD",
        headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Prefer: "count=exact", Range: "0-0" },
        signal: AbortSignal.timeout(60_000),
      });
      if (response.ok) {
        expected = Number((response.headers.get("content-range") ?? "").split("/")[1]);
      } else {
        fail(`could not count ${table}: HTTP ${response.status}`);
      }
    } catch (error) {
      fail(`could not count ${table}: ${error.message}`);
    }
    const exported = dataset === HADITH_DATASET
      ? Object.entries(manifest.datasets ?? {})
          // hadith_books is a catalogue of the books, not a book: counting its nine rows made the
          // sum 36,305 against a database total of 36,296 and failed the guard on a pack that was
          // exactly right. A filter that matches by prefix has to name the one entry the prefix
          // catches and the meaning does not.
          .filter(([name]) => name !== "hadith_books" && (name === HADITH_DATASET || name.startsWith(`${HADITH_DATASET}_`)))
          .reduce((total, [, definition]) => total + (Number(definition?.count) || 0), 0)
      : manifest.datasets?.[dataset]?.count;
    if (Number.isInteger(expected)) {
      try {
        assertPackComplete(dataset, exported, expected);
        console.log(`[pack-guard] ${dataset}: ${exported} rows, matching ${table} where published`);
      } catch (error) {
        fail(error.message);
      }
    }
  }
}

if (failures > 0) {
  console.error(`PACK_GUARD_FAILED: ${failures} problem(s) in ${PACK_DIR}`);
  process.exit(1);
}
console.log(`PACK_GUARD_PASSED: ${Object.keys(manifest.datasets ?? {}).length} datasets within the size ceiling, manifest counts agree, scripture counts match the database`);
