import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

/**
 * The guard's own proof, in the repository rather than in a report.
 *
 * scripts/verify-pack-paths.mjs exists because the hadith corpus split and five readers kept naming the
 * file it used to be. Its failing case was first shown by pointing it at the split tree by hand, which
 * is a proof that lasts until the next person who does not run it. These two cases are that run.
 */

const CHECK = "scripts/verify-pack-paths.mjs";

function packRoot({ manifest, files }) {
  const root = mkdtempSync(join(tmpdir(), "pack-paths-"));
  mkdirSync(join(root, "public/offline-content/v1"), { recursive: true });
  writeFileSync(join(root, "public/offline-content/v1/manifest.json"), JSON.stringify(manifest));
  mkdirSync(join(root, "scripts"), { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(join(root, "scripts", name), body);
  return root;
}

const manifestWithoutHadith = {
  version: "fixture",
  datasets: {
    surahs: { path: "/offline-content/v1/surahs.json", count: 114 },
    ayahs: { path: "/offline-content/v1/ayahs.json", count: 6236 },
  },
};

test("a script naming the retired monolith fails the check", () => {
  const root = packRoot({
    manifest: manifestWithoutHadith,
    files: { "stale-reader.mjs": 'const p = "offline-content/v1/hadith.json";\n' },
  });
  const run = spawnSync(process.execPath, [CHECK, "--root", root], { encoding: "utf8" });
  assert.notEqual(run.status, 0, "a path the manifest does not declare must fail the check");
  assert.match(run.stderr, /stale-reader\.mjs:1 names \/offline-content\/v1\/hadith\.json/);
});

test("a dataset list naming a dataset the manifest does not declare fails the check", () => {
  // The fifth failure was this shape and not a path: verify-project-integrity.mjs demanded a bare
  // `hadith` dataset entry, a name used as a key with no .json anywhere.
  const root = packRoot({
    manifest: manifestWithoutHadith,
    files: {
      "integrity.mjs": "const expectedDatasets = {\n  surahs: 'surahs',\n  hadith: 'hadith',\n};\n",
    },
  });
  const run = spawnSync(process.execPath, [CHECK, "--root", root], { encoding: "utf8" });
  assert.notEqual(run.status, 0, "a dataset name the manifest does not declare must fail the check");
  assert.match(run.stderr, /lists dataset hadith in expectedDatasets/);
});

test("a comment mentioning a retired file does not fail the check", () => {
  const root = packRoot({
    manifest: manifestWithoutHadith,
    files: { "note.mjs": '// hadith.json used to live here, see offline-content/v1/hadith.json\nconst ok = 1;\n' },
  });
  const run = spawnSync(process.execPath, [CHECK, "--root", root], { encoding: "utf8" });
  assert.equal(run.status, 0, "a comment cannot read a file, so it must not fail the check");
});

test("a script that names only declared files passes", () => {
  const root = packRoot({
    manifest: manifestWithoutHadith,
    files: { "reader.mjs": 'const p = "offline-content/v1/ayahs.json";\n' },
  });
  const run = spawnSync(process.execPath, [CHECK, "--root", root], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});
