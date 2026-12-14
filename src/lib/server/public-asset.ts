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

/**
 * Text of a file under `public/`, cached per path for the life of the isolate.
 *
 * Disk first, assets second, which is the order this comment always claimed and the code did not
 * do. Asking `getCloudflareContext` for the ASSETS binding outside the Worker starts a local
 * workerd instance that opens its own SQLite state, and the build has two of those in one job: on
 * 2026-12-13 that collision surfaced as `SQLITE_BUSY` during "Collecting page data", and every
 * content read after it aborted. The aborts then fell through to repo fallback data, and 384
 * pages were prerendered from it while the deploy reported success.
 *
 * A build, a test and the Node renderer all have a filesystem, so the first read succeeds and
 * nothing ever starts workerd. The Worker has no filesystem, so the read throws and the assets
 * binding answers, which is the only place that path is needed.
 */
export async function readPublicText(relPath: string): Promise<string> {
  const cached = textCache.get(relPath);
  if (cached !== undefined) return cached;
  let text: string | null = null;
  try {
    text = await readFromDisk(relPath);
  } catch {
    text = null;
  }
  if (text === null) text = await readFromWorkerAssets(relPath);
  if (text === null) {
    throw new Error(`public asset could not be read from disk or from the assets binding: ${relPath}`);
  }
  textCache.set(relPath, text);
  return text;
}

/** Parsed JSON of a file under `public/`. */
export async function readPublicJson<T>(relPath: string): Promise<T> {
  return JSON.parse(await readPublicText(relPath)) as T;
}
