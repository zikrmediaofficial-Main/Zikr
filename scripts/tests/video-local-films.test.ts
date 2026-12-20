import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";

// A row may name /videos/<file> only if the build carries that file. The manifest is the
// allowlist, and this test is what keeps it honest: every entry is on disk, and its bytes are
// the bytes we recorded when we took the film off the delivery account.
const manifest = JSON.parse(
  readFileSync(new URL("../../src/features/videos/data/local-films.json", import.meta.url), "utf8"),
) as { films: Array<{ file: string; bytes: number; sha256: string }> };

assert.ok(manifest.films.length > 0, "the manifest must list the films we host");

for (const film of manifest.films) {
  const path = new URL(`../../public/videos/${film.file}`, import.meta.url);
  const size = statSync(path).size;
  assert.equal(size, film.bytes, `${film.file}: the deployed file must be the recorded size`);
  const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
  assert.equal(digest, film.sha256, `${film.file}: the deployed file must be the recorded bytes`);
}

const page = readFileSync(new URL("../../src/app/(ar)/videos/[slug]/page.tsx", import.meta.url), "utf8");
assert.ok(page.includes("SITE_FILM_PATH.test(candidate)"), "the page must accept a film we host");
assert.ok(page.includes(String.raw`/^\/videos\/[A-Za-z0-9._-]+\.mp4$/`), "only /videos/<name>.mp4 is a hosted film");

console.log(`Hosted-film manifest passed: ${manifest.films.length} films, every byte verified.`);
