import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// getInternalGeneratedVideos had the same shape the hub had until 23 December: getVideos capped its
// list first and the film filter ran afterwards, so a row that is not a film spent one of the
// caller's slots. The hub is fixed; this is the other caller, and the bug was waiting for the next
// one. The assertion is about the order of the two operations, because that is the whole defect.

const source = readFileSync(
  new URL("../../src/features/videos/services/videos.ts", import.meta.url).pathname,
  "utf8",
);

test("getInternalGeneratedVideos widens the read before it filters and caps", () => {
  const start = source.indexOf("export async function getInternalGeneratedVideos(limit");
  assert.ok(start > 0, "getInternalGeneratedVideos must still exist");
  const body = source.slice(start, start + 900);
  assert.match(
    body,
    /getVideos\(undefined, Math\.min\(100, safeLimit \* 2\), options\)/,
    "the read must ask for more rows than the caller wants, so the filter cannot shorten the result",
  );
  assert.match(body, /\.filter\(isInternalGeneratedVideo\)/, "the film filter still decides what is returned");
  assert.match(body, /\.slice\(0, safeLimit\)/, "and the caller's number is applied after the filter");
});
