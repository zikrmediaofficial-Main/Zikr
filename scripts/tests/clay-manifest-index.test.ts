import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  CLAY_MANIFEST_DIRECTORY,
  CLAY_MANIFESTS,
  type ClayManifestEntry,
} from "../../src/features/videos/data/clay-manifest-index.generated";
import { resolveManifestPathForFilmSha } from "../../src/features/videos/services/clay-manifest-index";

// 0. The generated index is the directory, not a copy of it that somebody remembered to update.
{
  const onDisk = readdirSync(CLAY_MANIFEST_DIRECTORY)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => `${CLAY_MANIFEST_DIRECTORY}/${name}`);
  const indexed = CLAY_MANIFESTS.map((entry) => entry.manifestPath);
  assert.deepEqual(indexed, onDisk, "the generated index must list every manifest on disk, and no other");
}

// 0b. And each sha it carries is the manifest's own, so a manifest edited without regenerating is caught.
{
  for (const entry of CLAY_MANIFESTS) {
    const parsed = JSON.parse(readFileSync(join(process.cwd(), entry.manifestPath), "utf8")) as { film_sha256?: unknown };
    const declared = typeof parsed.film_sha256 === "string" ? parsed.film_sha256.trim().toLowerCase() : null;
    assert.equal(entry.filmSha256, declared, `${entry.manifestPath}: the index sha must be the manifest's sha`);
  }
}

// 1. A film sha that exactly one manifest declares resolves to that manifest.
{
  const lut = CLAY_MANIFESTS.find((entry) => entry.manifestPath.endsWith("/lut.json"));
  assert.ok(lut?.filmSha256, "lut.json carries a film sha");
  const resolved = resolveManifestPathForFilmSha(lut!.filmSha256!);
  assert.equal(resolved.ok, true);
  if (resolved.ok) assert.equal(resolved.manifestPath, lut!.manifestPath);
}

// 2. A sha no manifest declares refuses, and says what is missing rather than picking the nearest manifest.
{
  const resolved = resolveManifestPathForFilmSha("0".repeat(64));
  assert.equal(resolved.ok, false);
  if (!resolved.ok) {
    assert.equal(resolved.reason, "manifest_not_resolvable");
    assert.match(resolved.message, /No manifest in the repo declares this film's sha256/);
  }
}

// 3. Two manifests declaring one sha refuse rather than choosing. Built here because the repo has no such
//    pair, and the rule has to hold before one appears by accident.
{
  const index: ClayManifestEntry[] = [
    { manifestPath: "scripts/clay-series/manifests/a.json", filmSha256: "a".repeat(64) },
    { manifestPath: "scripts/clay-series/manifests/b.json", filmSha256: "a".repeat(64) },
  ];
  const resolved = resolveManifestPathForFilmSha("a".repeat(64), index);
  assert.equal(resolved.ok, false);
  if (!resolved.ok) {
    assert.equal(resolved.reason, "manifest_ambiguous");
    assert.deepEqual(resolved.matches, [
      "scripts/clay-series/manifests/a.json",
      "scripts/clay-series/manifests/b.json",
    ]);
  }
}

// 4. A manifest with no film sha cannot resolve anything, which is honest rather than a guessed hash.
{
  const index: ClayManifestEntry[] = [{ manifestPath: "scripts/clay-series/manifests/adam.json", filmSha256: null }];
  assert.equal(resolveManifestPathForFilmSha("b".repeat(64), index).ok, false);
}

// 5. Case and whitespace in the sha are not a second film.
{
  const lut = CLAY_MANIFESTS.find((entry) => entry.manifestPath.endsWith("/lut.json"))!;
  const resolved = resolveManifestPathForFilmSha(`  ${lut.filmSha256!.toUpperCase()}  `);
  assert.equal(resolved.ok, true);
}

console.log("clay-manifest-index: ok");
