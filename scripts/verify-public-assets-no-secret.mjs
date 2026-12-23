#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import { resolve, relative, sep } from "node:path";

const root = resolve(process.argv[2] ?? ".open-next/assets");
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!secret) {
  throw new Error("SUPABASE_SERVICE_ROLE_KEY must be available to scan the public asset output.");
}

let scanned = 0;
let leakedPath = null;

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error("Refusing to skip a symbolic link in public assets: " + relative(root, path));
    }
    if (entry.isDirectory()) {
      await walk(path);
      continue;
    }
    if (!entry.isFile()) {
      throw new Error("Unsupported filesystem entry in public assets: " + relative(root, path));
    }
    const content = await readFile(path);
    scanned += 1;
    if (content.includes(Buffer.from(secret, "utf8"))) {
      leakedPath = relative(root, path).split(sep).join("/");
      return;
    }
  }
}

await walk(root);
if (leakedPath) {
  throw new Error("Supabase service-role secret was found in a public asset: " + leakedPath);
}
console.log("Public asset secret scan passed (" + scanned + " files).");
