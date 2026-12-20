import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Rule: every insert into video_generation_requests writes film_hash.
//
// #1425 put the column on the studio writer's path and left the factory's own inserts without it,
// so every row the scheduler seeded came out null - the rows the duplicate guard most needs. A
// guard that is set on one writer and not the other is not a guard, it is a guard-shaped hole.
const WORKER = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
const WRITER = readFileSync("src/features/videos/services/video-automation.ts", "utf8");

function insertBodies(source: string): string[] {
  const bodies: string[] = [];
  const marker = '"/rest/v1/video_generation_requests"';
  let index = source.indexOf(marker);
  while (index !== -1) {
    // The body of this insert sits within a short window after the URL.
    bodies.push(source.slice(index, index + 1600));
    index = source.indexOf(marker, index + marker.length);
  }
  return bodies;
}

const bodies = insertBodies(WORKER);
assert.ok(bodies.length >= 3, `expected the worker's three insert sites, found ${bodies.length}`);
for (const body of bodies) {
  assert.match(
    body,
    /method:\s*"POST"/,
    "the window after a video_generation_requests URL should be an insert",
  );
  assert.match(
    body,
    /film_hash:/,
    "every insert into video_generation_requests must write film_hash, or the guard falls back to its null-hash read",
  );
}

// The writer keeps writing it, and the value comes from the reader the guard and the backfill use -
// not from a direct read of `script`, which is a different film on rows whose words live in textAr.
assert.match(WRITER, /film_hash:\s*filmHashValue/, "the studio writer must keep writing film_hash");
assert.match(WORKER, /filmContentHash\(resolveFilmIdentity\(\{/, "the seed hash must come from resolveFilmIdentity");
assert.match(WORKER, /description:\s*typeof payload\.description === "string"/, "the seed identity must read the description like the writer does");

console.log(`film-hash-written-at-seed: ok (${bodies.length} insert sites)`);
