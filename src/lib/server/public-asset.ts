import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Reads a file that ships in `public/` (or a generated bundle under
 * `public/content-bundles/`) as text.
 *
 * The Cloudflare Worker has no filesystem at request time. A `readFile` there
 * throws or hands back nothing, and because most of these readers sit behind a
 * try/catch the failure arrived as an empty list rather than an error: that is
 * how search went dead, and how the surah plan type ended up creating plans
 * with zero ayahs. So on the Worker the same file is fetched from the deployed
 * static assets through the ASSETS binding, and everywhere else (build, tests,
 * `next dev`, the Node renderer) it is read from disk.
 *
 * This module is the only place under `src/` allowed to import `node:fs`.
 * `scripts/verify-server-fs-imports.mjs` fails the build otherwise.
 */

// Resolved text only: a Worker isolate is reused across requests, so a cached
// promise from a finished request would be awaited by the next one and throw
// "promise was created by a request that has since ended".
const textCache = new Map<string, string>();

async function readFromWorkerAssets(relPath: string): Promise<string | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const assets = (env as { ASSETS?: { fetch: (input: string) => Promise<Response> } }).ASSETS;
    if (!assets) return null;
    const response = await assets.fetch(new URL(`/${relPath}`, "https://assets.invalid").toString());
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

async function readFromDisk(relPath: string): Promise<string> {
  return readFile(path.join(process.cwd(), "public", relPath), "utf8");
}

/** Text of a file under `public/`, cached per path for the life of the isolate. */
export async function readPublicText(relPath: string): Promise<string> {
  const cached = textCache.get(relPath);
  if (cached !== undefined) return cached;
  const fromWorker = await readFromWorkerAssets(relPath);
  const text = fromWorker !== null ? fromWorker : await readFromDisk(relPath);
  textCache.set(relPath, text);
  return text;
}

/** Parsed JSON of a file under `public/`. */
export async function readPublicJson<T>(relPath: string): Promise<T> {
  return JSON.parse(await readPublicText(relPath)) as T;
}
