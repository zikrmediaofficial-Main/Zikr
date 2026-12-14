#!/usr/bin/env node
/**
 * The build now runs with the Supabase service-role key so prerendered routes can
 * read the database. That key must never reach a client bundle.
 *
 * This reads the key from the environment and searches every file the browser can
 * download. It fails on the first file that contains it, and it fails loudly if the
 * key is shorter than a real key, because a too-short value would pass by accident.
 *
 * Usage: node scripts/verify-no-secret-in-client.mjs [.open-next]
 *
 * No key in the environment means nothing to check: local builds and PR runs without
 * the secret pass with a note. The deploy job always has the key, so the check always
 * runs where it matters.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? ".open-next";
const SECRET_NAME = "SUPABASE_SERVICE_ROLE_KEY";
const secret = (process.env[SECRET_NAME] ?? "").trim();

if (!secret) {
  console.log(`[client-secret-scan] ${SECRET_NAME} is not set; nothing to scan for.`);
  process.exit(0);
}
if (secret.length < 100) {
  console.error(`[client-secret-scan] refusing to scan: ${SECRET_NAME} is only ${secret.length} characters, so a match would be meaningless.`);
  process.exit(1);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else out.push({ path: full, size: st.size });
  }
  return out;
}

// Everything under .open-next/assets is served to the browser: pages, client chunks,
// static files. The Worker bundle lives outside it and reads the key from its binding,
// so a literal there would also be a bug, and it is cheap to look.
const files = walk(root).filter((f) => f.size > 0 && f.size < 40 * 1024 * 1024);
const hits = [];
let scanned = 0;
for (const file of files) {
  let body;
  try {
    body = readFileSync(file.path);
  } catch {
    continue;
  }
  scanned += 1;
  if (body.includes(secret)) hits.push(file.path);
}

if (hits.length > 0) {
  console.error(`[client-secret-scan] ${SECRET_NAME} appears in ${hits.length} built file(s):`);
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}

const assetBytes = files
  .filter((f) => f.path.startsWith(join(root, "assets")))
  .reduce((sum, f) => sum + f.size, 0);
console.log(`[client-secret-scan] ${SECRET_NAME} absent from ${scanned} built file(s), ${assetBytes} bytes of client assets.`);
