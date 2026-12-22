// A FAILED READ IS NOT A MISSING FILM.
//
// On 2026-12-22 every published film's detail page answered 404 to a visitor: the gateway answered
// 402 to every read, getVideoBySlug turned that into an empty array, and the page called notFound().
// The hub's own cached body was in D1 the whole time, under a key that carries the query string, so
// a by-slug read could not see it.
//
// The fix is a table-level mirror: one body per table, no version, no query. This holds the parts
// that make it a fix rather than a coincidence. It reads the sources rather than importing them
// because the cache module is TypeScript with a server-only guard, and the repo's other source
// guards do the same.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const service = readFileSync("src/features/videos/services/videos.ts", "utf8");
const cache = readFileSync("src/lib/content-read-cache-d1.ts", "utf8");

test("the table key drops the version, the scope and the query", () => {
  assert.match(cache, /export function tableMirrorKey\(cacheKey: string\): string \| null \{/);
  assert.match(cache, /if \(parts\.length < 4 \|\| parts\[0\] !== "content-read"\) return null;/);
  assert.match(cache, /const path = parts\.slice\(3\)\.join\("\|"\)\.split\("\?"\)\[0\];/);
  assert.match(cache, /return path \? `table\|\$\{path\}` : null;/);
});

test("a successful read writes the table body as well as its own key", () => {
  assert.match(cache, /const tableKey = tableMirrorKey\(key\);/);
  assert.match(cache, /await writeCachedContentRead\(env, tableKey, body, ttlSeconds, at, log, null\);/);
});

test("the detail read distinguishes a failure from a missing film", () => {
  assert.match(service, /let readFailed = false;/);
  assert.match(service, /readFailed = true;/);
  const detail = service.slice(service.indexOf("export async function getVideoBySlug("));
  const failed = detail.indexOf("if (readFailed) {");
  const mirror = detail.indexOf("const mirrored = await mirrorVideoRowBySlug(slug);", failed);
  // The mirror answers with a discriminated value, not a row-or-null: "answered, and there is no such film"
  // is not "could not answer". A bare null collapsed the two on 22 December and an impossible slug rendered
  // the unavailable card at 200 instead of 404ing.
  assert.match(service, /type MirrorAnswer = \{ answered: true; row: Record<string, unknown> \| null \} \| \{ answered: false \};/);
  const answered = detail.indexOf("if (mirrored.answered) {", mirror);
  const noRow = detail.indexOf("if (mirrored.row === null) return null;", mirror);
  const unavailable = detail.indexOf('"VIDEO_UNAVAILABLE"', mirror);
  assert.ok(failed > -1 && mirror > failed, "a failed read must consult the mirror before it can 404");
  assert.ok(answered > mirror, "the mirror's own answer decides whether the film is missing");
  assert.ok(noRow > answered, "an answered mirror with no row is a missing film, and 404s");
  assert.ok(unavailable > mirror, "with no mirror at all the page says unavailable, not missing");
  assert.ok(noRow < unavailable, "a film absent from the mirror 404s; only no mirror at all 503s");
});

test("a mirror answer is visible to an operator", () => {
  assert.match(service, /served \/videos\/\$\{slug\} from the D1 videos table mirror/);
  assert.match(service, /listing served from the D1 table mirror/);
});

test("the listing falls back to the mirror only when the read failed", () => {
  assert.match(service, /if \(status\.failed\) \{\s*const mirrored = await mirrorVideoRows\(\);/);
});

test("both fallbacks read the D1 videos table, and the detail read asks for a slug", () => {
  // The table-body cache key is written only when a live read succeeds. On 2026-12-22 none had succeeded
  // since that writer landed, so the key never existed and every film answered "unavailable" while its row
  // sat in D1. The fallbacks read the table itself, which is the same source for the listing and the detail.
  assert.match(service, /readVideoRowsFromMirrorTable\(await workerEnvForMirror\(\), \{ slug, limit: 1 \}\)/);
  assert.match(service, /readVideoRowsFromMirrorTable\(await workerEnvForMirror\(\), \{ limit \}\)/);
  assert.doesNotMatch(service, /readTableMirrorBody/);
});
