#!/usr/bin/env node
/**
 * Retention for snapshot prefixes in the private backup bucket.
 *
 *   node scripts/backup/retention.mjs [keep] [bucket]
 *
 * Keeps the newest <keep> snapshots (default 2) plus every snapshot whose
 * manifest marks it as a wave end (prefix name contains "-wave"). Older
 * snapshots are deleted object by object, so the free storage quota is never
 * threatened.
 */
const keep = Number(process.argv[2] ?? 2);
const bucket = process.argv[3] ?? "zikr-backups";
const url = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
const headers = { Authorization: `Bearer ${key}`, apikey: key };

async function list(prefix) {
  const response = await fetch(`${url}/storage/v1/object/list/${bucket}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ prefix, limit: 1000, sortBy: { column: "name", order: "asc" } }),
  });
  if (!response.ok) throw new Error(`list failed: ${response.status} ${await response.text()}`);
  return response.json();
}

const top = await list("");
const prefixes = top.filter((row) => row.id === null || row.name.endsWith("/") === false).map((row) => row.name).filter((name) => /^\d{8}T\d{6}Z$/.test(name));
prefixes.sort();
const waves = prefixes.filter((name) => name.includes("-wave"));
const plain = prefixes.filter((name) => !name.includes("-wave"));
const keepSet = new Set([...plain.slice(-keep), ...waves]);
const drop = prefixes.filter((name) => !keepSet.has(name));

let deleted = 0;
for (const prefix of drop) {
  const objects = await list(prefix);
  const paths = objects.map((row) => `${prefix}/${row.name}`);
  if (!paths.length) continue;
  const response = await fetch(`${url}/storage/v1/object/${bucket}`, {
    method: "DELETE",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: paths }),
  });
  if (!response.ok) throw new Error(`delete failed for ${prefix}: ${response.status} ${await response.text()}`);
  deleted += paths.length;
  console.log(`deleted ${prefix} (${paths.length} objects)`);
}
console.log(JSON.stringify({ snapshots: prefixes.length, kept: keepSet.size, deleted_objects: deleted }));
