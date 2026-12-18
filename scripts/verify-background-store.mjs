#!/usr/bin/env node
/**
 * Every background plate the store names must exist on disk.
 *
 * On 2026-12-18 the store named public/clay-sets/set-04-shore-11636a37.png while the file on disk was
 * ...-11637a37.png, one character apart. Every film whose asset topic resolved to that set died inside
 * ffmpeg with "Command failed" and no stderr, which reads like a renderer bug: the file is right there
 * in the repo and nothing between the JSON and ffmpeg asked whether it exists. The Al-Jumu'ah film got
 * through the source gate, the storyboard ceiling, the caption builder and the long-form envelope, and
 * then failed on a filename.
 *
 * So this runs before a render rather than after one, and it names the near miss: "does not exist, did
 * you mean ..." is a five-second fix, "does not exist" is a search.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const STORE = process.env.BACKGROUND_STORE || "src/features/videos/data/background-store.json";

/** Levenshtein distance, for naming the nearest existing file rather than only the failure. */
function distance(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return rows[a.length][b.length];
}

/** The existing file in the same directory whose name is closest to the one that is missing. */
export function nearestExisting(path) {
  const dir = dirname(path);
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  const wanted = path.split("/").pop() ?? path;
  let best = null;
  for (const name of names) {
    const d = distance(wanted, name);
    if (!best || d < best.distance) best = { name, distance: d };
  }
  // Only suggest something that is plausibly the same file rather than the alphabetically nearest.
  return best && best.distance <= Math.max(2, Math.round(wanted.length * 0.2)) ? join(dir, best.name) : null;
}

/** Every path the store names, with what names it, so a failure can say which set broke. */
export function storedPaths(store) {
  const entries = [];
  for (const plate of store.plates ?? []) {
    if (typeof plate?.path === "string") entries.push({ kind: "plate", id: plate.id ?? "(unnamed)", path: plate.path });
  }
  for (const sequence of store.sequences ?? []) {
    for (const path of sequence?.plates ?? []) {
      if (typeof path === "string") entries.push({ kind: "sequence", id: sequence.id ?? "(unnamed)", path });
    }
  }
  return entries;
}

export function missingPaths(store, exists = existsSync) {
  return storedPaths(store).filter((entry) => !exists(entry.path));
}

function main() {
  let store;
  try {
    store = JSON.parse(readFileSync(STORE, "utf8"));
  } catch (error) {
    console.error(`❌ ${STORE} could not be read: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    return;
  }
  const missing = missingPaths(store);
  if (!missing.length) {
    const count = storedPaths(store).length;
    console.log(`✅ background store: all ${count} plate paths resolve on disk`);
    return;
  }
  for (const entry of missing) {
    const near = nearestExisting(entry.path);
    console.error(
      `❌ background ${entry.kind} "${entry.id}" names ${entry.path}, which does not exist` +
        (near ? ` - did you mean ${near}?` : " - and no file in that directory is close to it"),
    );
  }
  console.error("❌ background store: a render would fail inside ffmpeg with no stderr for each of these");
  process.exitCode = 1;
}

if (process.argv[1] && process.argv[1].endsWith("verify-background-store.mjs")) main();
