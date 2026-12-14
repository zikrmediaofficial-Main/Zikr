#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261030110000_foreign_key_supporting_indexes.sql"),
  "utf8",
);
const indexes = [
  ["hadith_explanations", "hadith_id", "idx_hadith_explanations_hadith_id"],
  ["recent_recitations", "user_id", "idx_recent_recitations_user_id"],
  ["recent_recitations", "reciter_id", "idx_recent_recitations_reciter_id"],
  ["reciter_favorites", "reciter_id", "idx_reciter_favorites_reciter_id"],
  ["tawasheeh_favorites", "tawasheeh_id", "idx_tawasheeh_favorites_tawasheeh_id"],
  ["tawasheeh_playlist_items", "tawasheeh_id", "idx_tawasheeh_playlist_items_tawasheeh_id"],
  ["tawasheeh_playlists", "user_id", "idx_tawasheeh_playlists_user_id"],
];
for (const [table, column, index] of indexes) {
  const pattern = new RegExp(
    `CREATE INDEX IF NOT EXISTS ${index}\\s+ON public\\.${table} USING btree \\(${column}\\)`,
    "i",
  );
  assert.match(migration, pattern, `Missing FK-support index ${index} on ${table}(${column})`);
}
console.log("Foreign-key supporting index contract passed.");

const templateVersionIndexes = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261106020000_video_template_version_fk_indexes.sql"),
  "utf8",
);
for (const column of ["created_by", "reviewed_by", "activated_by"]) {
  assert.match(
    templateVersionIndexes,
    new RegExp(`CREATE INDEX IF NOT EXISTS video_template_versions_${column}_idx\\s+ON public\\.video_template_versions \\(${column}\\)`, "i"),
    `Missing video_template_versions foreign-key index for ${column}`,
  );
}

const reconciledTemplateVersionIndexes = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261106061131_video_template_version_fk_indexes_reconcile.sql"),
  "utf8",
);
for (const column of ["created_by", "reviewed_by", "activated_by"]) {
  assert.match(reconciledTemplateVersionIndexes, new RegExp(`CREATE INDEX IF NOT EXISTS video_template_versions_${column}_idx\\s+ON public\\.video_template_versions \\(${column}\\)`, "i"));
}

// A partial index predicated on `published IS TRUE` cannot be used by a query that writes
// `published = true`: PostgreSQL will not prove the bare column implies the IS TRUE test, so the
// planner never considers the index. No error, no warning, correct results, sequential scan.
//
// Found on 2026-12-13. The hadith search took 16.0 s to return 31 rows; the same query with
// `published is true` took 151.8 ms through hadiths_searchable_normalized_idx. The tell was
// 88,052 buffer hits on a 31-row result and nothing else in the system noticed, which is why
// this is a test now rather than a note.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const migrationsDir = resolve(process.cwd(), "supabase/migrations");
const partialPublishedTables = new Set();
for (const file of readdirSync(migrationsDir)) {
  if (!file.endsWith(".sql")) continue;
  const sql = readFileSync(join(migrationsDir, file), "utf8");
  for (const m of sql.matchAll(
    /create\s+index[^;]*?\bon\s+(?:public\.)?(\w+)[^;]*?where\s*\(?\s*published\s+is\s+true/gi,
  )) {
    partialPublishedTables.add(m[1].toLowerCase());
  }
}
assert.ok(partialPublishedTables.has("hadiths"), "the migration reader must find the hadiths partial index");

function walkSources(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...walkSources(path));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(path);
  }
  return out;
}

const predicateOffenders = [];
for (const file of walkSources(resolve(process.cwd(), "src"))) {
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!/plfts\(|searchable_normalized=fts\./.test(line)) continue;
    for (const table of partialPublishedTables) {
      if (!new RegExp(`/rest/v1/${table}\\?`).test(line)) continue;
      if (/published=eq\.true/.test(line)) {
        predicateOffenders.push(`${file}: /rest/v1/${table} pairs a full-text filter with published=eq.true, which cannot use the partial index predicated on published IS TRUE`);
      }
    }
  }
}
assert.deepEqual(
  predicateOffenders,
  [],
  "a search filter on a partial-indexed table must write published=is.true, or the index is silently unused",
);
console.log(`Partial-index predicate contract passed over ${partialPublishedTables.size} tables.`);
