#!/usr/bin/env node
/**
 * Drop what the public Worker never needs from its build output, before upload.
 *
 * Measured on the failing deploy of 2026-12-10 (run 48415586487), the build carried
 * 236.14 MB outside assets, of which:
 *   vendor/ffmpeg                    76.13 MB
 *   vendor/ffmpeg-linux-x64.gz       28.00 MB
 *   public/offline-content/...       24.61 MB (hadith.json + ayahs.json)
 *   handler.mjs                      11.30 MB
 *
 * None of the first three belongs in the public Worker:
 *   - ffmpeg is a 76 MB binary that the video pipeline runs in CI, never at request
 *     time. The only in-app reference is a comment in src/lib/supabase/server.ts, and
 *     src/features/videos/providers/clip-sequence.ts (the module that does exec it) has
 *     no importer anywhere in src.
 *   - server-functions/default/public is a duplicate of .open-next/assets, which the
 *     ASSETS binding serves. Server code is not allowed to read the filesystem here:
 *     scripts/verify-server-fs-imports.mjs enforces that.
 *
 * Removing them cuts the upload by more than half and takes the instantiation cost of a
 * 76 MB binary off the Worker. The handler budget is asserted separately.
 *
 * Usage: node scripts/trim-public-build.mjs [.open-next]
 */
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? ".open-next";
const serverDefault = join(root, "server-functions", "default");

const targets = [
  join(serverDefault, "vendor", "ffmpeg"),
  join(serverDefault, "vendor", "ffmpeg-linux-x64.gz"),
  join(serverDefault, "public"),
];

function sizeOf(path) {
  try {
    const stat = statSync(path);
    if (!stat.isDirectory()) return stat.size;
  } catch {
    return 0;
  }
  let total = 0;
  const stack = [path];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else {
        try {
          total += statSync(full).size;
        } catch {
          /* a file that vanished mid-walk is not a finding */
        }
      }
    }
  }
  return total;
}

let freed = 0;
for (const target of targets) {
  if (!existsSync(target)) continue;
  const bytes = sizeOf(target);
  rmSync(target, { recursive: true, force: true });
  freed += bytes;
  console.log(`trim-public-build: removed ${target} (${(bytes / 1048576).toFixed(2)} MB)`);
}

if (freed === 0) console.log("trim-public-build: nothing to remove; the build was already trimmed");
else console.log(`trim-public-build: freed ${(freed / 1048576).toFixed(2)} MB from the upload`);
