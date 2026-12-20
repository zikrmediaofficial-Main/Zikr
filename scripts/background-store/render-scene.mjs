#!/usr/bin/env node
/**
 * Render one scene clip from a recipe: a clay plate, a camera move, an exposure breath and grain.
 *
 * The recipe is the artefact. A clip is what the recipe produces, and this file is the only place that
 * produces it - the scene generator calls it in process, and the film renderer calls it through the
 * command line when a scene in the store carries a recipe instead of a committed file. One
 * implementation, two callers, so a proof film and a rendered film cannot drift apart.
 *
 * Usage:
 *   node scripts/background-store/render-scene.mjs --recipe '{"plate":"media/clay-sets/...","move":"push","breath":0.01,"grain":4,"seconds":5}' --out /tmp/scene.mp4
 *   node scripts/background-store/render-scene.mjs --json-file /tmp/scene-recipe.json --out /tmp/scene.mp4
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const MOVES = JSON.parse(readFileSync(new URL("./moves.json", import.meta.url), "utf8"));
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;

/** The filter chain a recipe describes. Shared by the generator and the renderer. */
export function sceneFilter(recipe, width = WIDTH, height = HEIGHT, fps = FPS) {
  const move = MOVES[recipe.move];
  if (!move) throw new Error(`unknown move: ${recipe.move}`);
  const seconds = Number(recipe.seconds);
  if (!(seconds > 0)) throw new Error("a scene recipe needs a positive seconds");
  const frames = Math.max(2, Math.round(seconds * fps));
  const p = `on/${frames - 1}`;
  const fill = (text) =>
    String(text)
      .replaceAll("{W}", String(width))
      .replaceAll("{H}", String(height))
      .replaceAll("{S}", String(seconds))
      .replaceAll("{p}", p);
  const head = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`;
  const camera =
    move.type === "zoompan"
      ? `zoompan=z='${fill(move.zoom)}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${width}x${height}:fps=${fps}`
      : (() => {
          const sw = Math.round(width * move.scale);
          const sh = Math.round(height * move.scale);
          return `scale=${sw}:${sh},setsar=1,crop=${width}:${height}:x='${fill(move.x)}':y='${fill(move.y)}'`;
        })();
  const breath = Number(recipe.breath ?? 0);
  const grain = Number(recipe.grain ?? 0);
  return [
    head,
    camera,
    `fps=${fps}`,
    ...(breath > 0 ? [`eq=brightness='${breath}*sin(2*PI*t/3.5)':eval=frame`] : []),
    ...(grain > 0 ? [`noise=alls=${grain}:allf=t+u`] : []),
    "format=yuv420p",
  ].join(",");
}

export function renderScene(recipe, outPath, root = process.cwd()) {
  const plate = path.isAbsolute(recipe.plate) ? recipe.plate : path.join(root, recipe.plate);
  mkdirSync(path.dirname(outPath), { recursive: true });
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error",
    "-loop", "1", "-framerate", String(FPS), "-t", String(recipe.seconds), "-i", plate,
    "-vf", sceneFilter(recipe),
    "-r", String(FPS), "-t", String(recipe.seconds),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart", "-an", outPath,
  ], { maxBuffer: 32 * 1024 * 1024 });
  return outPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
  const out = value("--out");
  const jsonFile = value("--json-file");
  const raw = value("--recipe");
  if (!out || (!raw && !jsonFile)) {
    console.error("usage: render-scene.mjs (--recipe <json> | --json-file <path>) --out <file>");
    process.exit(2);
  }
  const recipe = jsonFile ? JSON.parse(readFileSync(jsonFile, "utf8")) : JSON.parse(raw);
  renderScene(recipe, out);
  console.log(out);
}
