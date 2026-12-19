#!/usr/bin/env node
/**
 * Import the built Worker and fail if it throws.
 *
 * The deploy runs this after the OpenNext build and before the upload. On 19 December a bundle that
 * threw at module initialisation reached production and answered 1101 to every uncached request for
 * three and a half minutes while wrangler reported a 412 ms startup and every other guard passed.
 * This is the guard that would have stopped it.
 *
 * `cloudflare:*` specifiers are resolved to a stub (scripts/lib/cloudflare-scheme-stub.mjs) because
 * node refuses the scheme before any code runs; without that the guard fails every deploy for a
 * reason that has nothing to do with the Worker. Everything else evaluates for real.
 *
 * Usage: node scripts/import-built-worker.mjs [.open-next/worker.js]
 */
import { register } from "node:module";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const target = resolve(process.argv[2] ?? ".open-next/worker.js");

if (!existsSync(target)) {
  console.error(`::error::${target} is missing, so this step cannot prove the bundle evaluates. Not a pass.`);
  process.exit(1);
}

register("./lib/cloudflare-scheme-stub.mjs", import.meta.url);

try {
  await import(pathToFileURL(target).href);
  console.log(`The built worker module evaluated with no throw: ${target}`);
} catch (error) {
  console.error(
    "::error::The built worker throws when its module is evaluated. This is the defect that took production down on 2026-12-19: every uncached request answers 1101 while the run reports success. Refusing to upload it.",
  );
  console.error(error?.stack ?? String(error));
  process.exit(1);
}
