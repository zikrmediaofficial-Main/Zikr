#!/usr/bin/env node
/**
 * Uploads one snapshot directory to a PRIVATE Supabase storage bucket and
 * verifies every object by reading it back (size + sha256).
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/backup/upload.mjs <snapshot dir> [bucket]
 *
 * The bucket is created private if it does not exist. Nothing is overwritten:
 * every snapshot lands under its own dated prefix.
 */
import { createHash } from "node:crypto";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: upload.mjs <snapshot dir> [bucket]");
const bucket = process.argv[3] ?? "zikr-backups";
const url = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

const headers = { Authorization: `Bearer ${key}`, apikey: key };
const stamp = path.basename(dir).replace(/^snapshot-/, "");
const prefix = `${stamp}`;

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

async function ensureBucket() {
  const check = await fetch(`${url}/storage/v1/bucket/${bucket}`, { headers });
  if (check.ok) return "exists";
  const created = await fetch(`${url}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ id: bucket, name: bucket, public: false, file_size_limit: null }),
  });
  if (!created.ok) throw new Error(`bucket create failed: ${created.status} ${await created.text()}`);
  return "created";
}

const bucketState = await ensureBucket();
const files = (await readdir(dir)).filter((name) => name !== "upload-report.json").sort();
const report = [];

const CHUNK = 40 * 1024 * 1024; // Supabase Storage caps one object at 50 MB.

async function putObject(objectPath, body) {
  const upload = await fetch(`${url}/storage/v1/object/${bucket}/${objectPath}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/octet-stream", "x-upsert": "false" },
    body,
  });
  if (!upload.ok) {
    const text = await upload.text();
    // Re-running an upload must be safe: an object that is already there is
    // verified by the read-back below instead of failing the whole snapshot.
    if (!text.includes("KeyAlreadyExists")) {
      throw new Error(`upload failed for ${objectPath}: ${upload.status} ${text}`);
    }
  }
  const back = await fetch(`${url}/storage/v1/object/${bucket}/${objectPath}`, { headers });
  if (!back.ok) throw new Error(`read-back failed for ${objectPath}: ${back.status}`);
  const returned = Buffer.from(await back.arrayBuffer());
  const remoteHash = sha256(returned);
  return { ok: remoteHash === sha256(body) && returned.length === body.length, hash: remoteHash };
}

for (const name of files) {
  const file = path.join(dir, name);
  const info = await stat(file);
  if (!info.isFile()) continue;
  const body = await readFile(file);
  const localHash = sha256(body);

  if (body.length <= CHUNK) {
    const objectPath = `${prefix}/${name}`;
    const { ok } = await putObject(objectPath, body);
    report.push({ file: objectPath, bytes: body.length, sha256: localHash, read_back_ok: ok });
    console.log(`${ok ? "ok  " : "FAIL"} ${objectPath} ${body.length} bytes ${localHash.slice(0, 12)}`);
    if (!ok) throw new Error(`verification failed for ${name}`);
    continue;
  }

  // Too big for one object: split into fixed chunks. Restore with
  // `cat <name>.part-* > <name>` then check the sha256 recorded here.
  const chunks = [];
  const count = Math.ceil(body.length / CHUNK);
  for (let index = 0; index < count; index += 1) {
    const slice = body.subarray(index * CHUNK, Math.min((index + 1) * CHUNK, body.length));
    const objectPath = `${prefix}/${name}.part-${String(index).padStart(3, "0")}`;
    const { ok } = await putObject(objectPath, slice);
    chunks.push({ file: objectPath, bytes: slice.length, sha256: sha256(slice), read_back_ok: ok });
    console.log(`${ok ? "ok  " : "FAIL"} ${objectPath} ${slice.length} bytes`);
    if (!ok) throw new Error(`verification failed for ${objectPath}`);
  }
  report.push({
    file: `${prefix}/${name}`,
    bytes: body.length,
    sha256: localHash,
    read_back_ok: chunks.every((chunk) => chunk.read_back_ok),
    chunked: true,
    chunk_count: chunks.length,
    chunks,
  });
  console.log(`ok   ${prefix}/${name} ${body.length} bytes in ${chunks.length} chunks ${localHash.slice(0, 12)}`);
}

const manifest = {
  bucket,
  bucket_state: bucketState,
  prefix,
  uploaded_at: new Date().toISOString(),
  objects: report,
  total_bytes: report.reduce((sum, row) => sum + row.bytes, 0),
  all_verified: report.every((row) => row.read_back_ok),
};
await writeFile(path.join(dir, "upload-report.json"), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ bucket, prefix, objects: report.length, all_verified: manifest.all_verified, total_bytes: manifest.total_bytes }));
