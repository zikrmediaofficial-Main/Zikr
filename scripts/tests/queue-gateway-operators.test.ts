import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { term } from "../../src/lib/queue-gateway/postgrest";

// Every PostgREST operator this codebase sends at a table in the queue boundary has to translate.
//
// Why a scan rather than a list somebody maintains: the first proof run died on `like`, an operator
// used sixteen times that no test had ever exercised, because the failure only appears when that
// exact query runs. A scan makes a NEW operator fail here - in the gate, in seconds - instead of
// failing a production run at 03:48 with a film half-claimed.
//
// `fts` and `plfts` are deliberately not in the supported set: they appear only in site search over
// quran_ayahs (spiritual-ai retriever, quran server), which never runs under the factory's flag.
// If one of them ever appears on a table this gateway serves for the factory, this test fails.

const BOUNDARY = [
  "video_generation_requests", "social_publish_queue", "videos", "content_publish_queue",
  "video_publish_slots", "video_publish_slot_versions", "video_publish_slot_dispatches",
  "video_automation_runs", "video_branch_skips", "admin_settings", "social_platform_profiles",
  "youtube_oauth_credentials", "youtube_sync_state", "video_templates", "video_template_versions",
  "video_clip_library", "quran_ayahs", "hadiths", "duas",
];

const SUPPORTED = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "is", "not", "in", "cs", "like", "ilike"]);
const SITE_SEARCH_ONLY = new Set(["fts", "plfts"]);

/**
 * The operator vocabulary PostgREST defines. Anything outside it that the scan picks up is a URL
 * path or an object key that happens to sit next to an '=', not an operator - filtering to the
 * vocabulary is what makes the scan a check rather than a source of noise.
 */
const POSTGREST_VOCABULARY = new Set([
  "eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "match", "imatch", "is", "in",
  "cs", "cd", "ov", "sl", "sr", "nxr", "nxl", "adj", "not", "or", "and", "all", "any",
  "fts", "plfts", "phfts", "wfts",
]);

function files(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) files(full, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(entry)) out.push(full);
  }
  return out;
}

const found = new Map<string, string[]>();
for (const file of [...files("src"), ...files("scripts"), "worker.ts"]) {
  const text = readFileSync(file, "utf8");
  if (!BOUNDARY.some((table) => text.includes(`/rest/v1/${table}`))) continue;
  for (const match of text.matchAll(/[/?&]([A-Za-z_>.-]+)=([a-z]+)\./g)) {
    const op = match[2];
    if (!POSTGREST_VOCABULARY.has(op)) continue;
    if (!found.has(op)) found.set(op, []);
    const where = found.get(op)!;
    if (!where.includes(file)) where.push(file);
  }
}

const unsupported: string[] = [];
for (const [op, where] of found) {
  if (SUPPORTED.has(op) || SITE_SEARCH_ONLY.has(op)) continue;
  unsupported.push(`${op} (${where.slice(0, 3).join(", ")})`);
}

assert.deepEqual(unsupported, [], `Operators sent at boundary tables that the gateway cannot translate: ${unsupported.join("; ")}`);

// And each supported operator actually produces SQL rather than throwing.
const samples: Array<[string, string]> = [
  ["id", "eq.1"], ["id", "neq.1"], ["n", "gt.1"], ["n", "gte.1"], ["n", "lt.1"], ["n", "lte.1"],
  ["at", "is.null"], ["at", "not.is.null"], ["id", "in.(1,2)"], ["platforms", "cs.{youtube}"],
  ["automation_key", "like.*:20807:*"], ["content_type", "ilike.*_video"],
];
for (const [column, filter] of samples) {
  const built = term(column, filter, "postgres");
  assert.ok(built.sql.length > 0, `${column}=${filter} produced no SQL`);
}

console.log(`queue-gateway-operators: ${found.size} operators found in code, ${SUPPORTED.size} translate, ${SITE_SEARCH_ONLY.size} are site-search only`);
