import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// A failed JS chunk is not a rendering error. reset() re-renders the same tree and never asks the
// browser for the missing file again, so the retry button does nothing and a transient network
// blip looks like a broken product. Both boundaries have to reload for that case.
const files = ["src/app/global-error.tsx", "src/app/(ar)/admin/error.tsx"];

for (const file of files) {
  test(`${file} reloads the page when a chunk failed to load`, () => {
    const source = readFileSync(file, "utf8");
    assert.match(source, /ChunkLoadError/, "recognises a chunk load failure");
    assert.match(
      source,
      /chunkFailed && claimChunkReload\(\)/,
      "the retry reloads the page for a chunk failure, but only while the one-per-session claim is unclaimed",
    );
    assert.match(source, /from "@\/lib\/chunk-reload-guard"/, "the claim comes from the shared guard");
    assert.match(source, /reset/, "a plain render error still retries through reset");
  });
}
