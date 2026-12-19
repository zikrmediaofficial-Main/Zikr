/**
 * Render a film's picture track straight from the store, and write the recipe that says what it drew.
 *
 * This is not a second renderer: it calls the same `renderSequenceBackground` the worker calls, with the
 * same store and the same picker, and it exists so the claim "the films draw from the library" can be
 * checked by watching a film rather than by reading the source. It writes the film and its recipe side by
 * side, and prints the scene-time spread - the number that says whether one scene carried the film.
 *
 * Usage: npx tsx scripts/background-store/render-proof-film.ts [--sequence quran-night-passage] [--seed x] [--out /tmp/proof]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  pickSequence,
  sceneSecondsFor,
  sequenceDurationSeconds,
  sequenceSceneIds,
  storeScenes,
  type BackgroundStore,
} from "../../src/features/videos/services/background-store";
import { renderSequenceBackground, writeSequenceRecipe } from "../../src/features/videos/services/sequence-background";

const ROOT = process.cwd();
const store = JSON.parse(readFileSync(path.join(ROOT, "src/features/videos/data/background-store.json"), "utf8")) as BackgroundStore;

const args = process.argv.slice(2);
const arg = (name: string, fallback: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const topic = arg("--topic", "quran");
const seed = arg("--seed", "proof-quran-2026-12-20");
const outDir = arg("--out", "/tmp/proof-film");
const wanted = arg("--sequence", "");

const sequence = wanted
  ? store.sequences.find((s) => s.id === wanted) ?? (() => { throw new Error("no such sequence: " + wanted); })()
  : pickSequence(store, topic, seed);
if (!sequence) throw new Error("the store has no usable sequence for " + topic);

mkdirSync(outDir, { recursive: true });
const started = Date.now();
const result = await renderSequenceBackground({
  temp: outDir,
  store,
  sequence,
  width: 1080,
  height: 1920,
});
const filmPath = path.join(outDir, `${sequence.id}.mp4`);
const { copyFileSync } = await import("node:fs");
copyFileSync(result.path, filmPath);
const recipePath = await writeSequenceRecipe(filmPath, result.recipe);

const seconds = result.recipe.scenes.map((scene) => scene.seconds);
const spread = {
  scenes: seconds.length,
  totalSeconds: sequenceDurationSeconds(sequence),
  longestSceneSeconds: Math.max(...seconds),
  shortestSceneSeconds: Math.min(...seconds),
  distinctSeconds: [...new Set(seconds)].sort((a, b) => a - b),
  perScene: result.recipe.scenes.map((scene) => `${scene.id} (${scene.kind}) ${scene.seconds}s @ ${scene.startSeconds}s`),
  clips: result.recipe.scenes.filter((scene) => scene.kind === "clip").length,
  plates: result.recipe.scenes.filter((scene) => scene.kind === "plate").length,
};
console.log(JSON.stringify({ sequence: sequence.id, topic, filmPath, recipePath, spread, renderMs: Date.now() - started }, null, 2));
writeFileSync(path.join(outDir, "proof.json"), JSON.stringify({ sequence: sequence.id, filmPath, recipePath, spread, store: { scenes: storeScenes(store).length, sequences: store.sequences.length } }, null, 2) + "\n");
