import assert from "node:assert/strict";
import { normalizeCachePurgePaths } from "../validate-cache-purge-paths.mjs";

const origin = "https://zikrmediaofficial.dpdns.org";
assert.deepEqual(
  normalizeCachePurgePaths("/videos,/en/videos,/ar/quran/al-fatihah", origin),
  ["/videos", "/en/videos", "/ar/quran/al-fatihah"],
);
assert.deepEqual(normalizeCachePurgePaths("/", origin), ["/"]);

for (const input of [
  "https://evil.example/path",
  "//evil.example/path",
  "/api/admin/users",
  "/admin",
  "/videos/../admin",
  "/videos/%2fadmin",
  "/videos?next=/admin",
  "/videos#fragment",
  "/videos/",
  "/videos//admin",
  "/unknown-section",
  "/videos, /videos",
  Array.from({ length: 21 }, (_, i) => "/videos/" + i).join(","),
]) {
  assert.throws(() => normalizeCachePurgePaths(input, origin), undefined, input);
}
assert.throws(() => normalizeCachePurgePaths("/videos", "http://zikrmediaofficial.dpdns.org"), /HTTPS/);
assert.throws(() => normalizeCachePurgePaths("/videos", "https://zikrmediaofficial.dpdns.org/path"), /HTTPS/);

console.log("cache purge path allowlist: accepted public routes only; path injection and oversized batches refused");
