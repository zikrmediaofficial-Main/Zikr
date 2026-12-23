#!/usr/bin/env node
// The Cloudflare Worker has no filesystem at request time, and a read that
// fails there is silent whenever the caller has a try/catch: search went dead
// and the surah plan type created plans with zero ayahs, both from the same
// cause. This guard fails the build when a server module imports node:fs
// outside the one module that is allowed to, so the next instance is caught
// here instead of on the live site.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// file -> why it is allowed to touch the filesystem.
const ALLOWED = new Map([
  [
    "src/lib/server/public-asset.ts",
    "the single reader for public/ files; it uses the ASSETS binding on the Worker and only touches the disk off Cloudflare",
  ],
  [
    "src/features/videos/providers/hf-space-provider.ts",
    "writes a temp file for the Node renderer; nothing imports the provider router from a route, and video rendering cannot run in the Worker",
  ],
  [
    "src/features/videos/providers/comfyui-provider.ts",
    "same Node renderer path as the Hugging Face provider",
  ],
  [
    "src/features/social/services/verse-gate-publish.ts",
    "the publish-path verse gate runs only on the Node publisher: it spawns python3 against a manifest in the checkout and probes that manifest with access(); it cannot run in the Worker, and its only importer is social-publishing.ts, which is already allowed for the same reason",
  ],
  [
    "src/features/social/services/social-publishing.ts",
    "the publish path stages one copy of the master so the glyph gate and the platform upload read the same bytes; this module already imports the gate, which spawns ffmpeg and cannot run in the Worker, and nothing under src/app imports it except a type-only import in the admin client",
  ],
  [
    "src/features/videos/services/caption-font-availability.ts",
    "checks that the caption family a render asks for exists in the fonts directory before ffmpeg runs; only scripts/jobs/template-video-automation.ts imports it, nothing in src/app or any route does, and the fonts live on the Node runner's disk",
  ],
]);

const FS_IMPORT = /(?:from\s*|require\(\s*)["'](?:node:)?(?:fs|fs\/promises)["']/;

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (/\.(?:ts|tsx|mts|cts)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const offenders = [];
for (const file of await walk(path.join(root, "src"))) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  const lines = (await readFile(file, "utf8")).split("\n");
  lines.forEach((line, index) => {
    if (FS_IMPORT.test(line) && !ALLOWED.has(rel)) {
      offenders.push(`${rel}:${index + 1}  ${line.trim()}`);
    }
  });
}

if (offenders.length) {
  console.error("[server-fs-imports] node:fs imported outside an allowed build-only module:");
  for (const line of offenders) console.error(`  ${line}`);
  console.error(
    "\nRead the file through readPublicJson/readPublicText from src/lib/server/public-asset.ts instead," +
      " or add the file to ALLOWED in scripts/verify-server-fs-imports.mjs with the reason it never runs in the Worker.",
  );
  process.exit(1);
}

console.log(`[server-fs-imports] ok (${ALLOWED.size} allowed module)`);
