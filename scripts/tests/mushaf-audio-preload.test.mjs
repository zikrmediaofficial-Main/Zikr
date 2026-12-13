import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const reader = readFileSync(join(root, "src/features/quran/components/mushaf-reader.tsx"), "utf8");

// The reader's audio element carries a remote src on mp3quran's CDN. With
// preload="metadata" the browser asks for bytes on every page turn for audio nobody
// pressed play on, which is real cost on a phone on mobile data. preload="none"
// fetches on play instead, and the app lane made the same change in the native shell.
const audioBlocks = [...reader.matchAll(/<audio\b[\s\S]*?>/g)].map((match) => match[0]);
assert.ok(audioBlocks.length > 0, "mushaf-reader.tsx must still render an audio element");

for (const block of audioBlocks) {
  const preload = block.match(/preload="([^"]+)"/)?.[1];
  assert.equal(
    preload,
    "none",
    `the mushaf reader's audio must carry preload="none", found ${preload === undefined ? "no preload attribute" : `"${preload}"`}`,
  );
}

console.log(`mushaf audio preload: ok (${audioBlocks.length} element${audioBlocks.length === 1 ? "" : "s"})`);
