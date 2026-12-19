/**
 * Render a background sequence: the scenes crossfading, each holding the frame for its own short
 * stretch, and a recipe that says exactly which scenes were drawn and which kind each one was.
 *
 * This lives outside the worker so the same code path can be exercised without a queue, a database or
 * a narration track - a proof film is the worker's picture path, not a re-implementation of it. The
 * worker used to hold this function privately, which meant "the films use the store" could only be
 * checked by reading the source. It sits under scripts/ rather than src/ because it writes files: src/
 * is bundled into the Worker, where a filesystem write is not available, and the build guard refuses a
 * node:fs import there rather than discovering it at runtime.
 *
 * Two kinds, two paths, one graph:
 *
 *   - a `plate` is a still. It is looped and given the shipped drift (a slow push) so it moves.
 *   - a `clip` is video. It is looped to length and used as it is; its motion is its own.
 *
 * Both are trimmed to the scene's seconds, so the scene-time a film spends on any one picture is a
 * number the store decides rather than a side effect of how long a file happens to be.
 */
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import {
  BACKGROUND_CROSSFADE_SECONDS,
  sceneById,
  sceneRenderSecondsFor,
  sequenceSceneIds,
  sequenceDurationSeconds,
  type BackgroundSequence,
  type BackgroundStore,
} from "../../src/features/videos/services/background-store";

const execFileAsync = promisify(execFile);

export type SequenceRecipeScene = {
  /** The scene's store id, which is what the recipe is for: a later reader can find the picture. */
  id: string;
  /** `plate` or `clip` - which path the renderer took for this scene. */
  kind: "plate" | "clip";
  /** The file the renderer read. */
  path: string;
  /** The still a clip was made from, when the store knows it. Null for a plate. */
  sourcePlate: string | null;
  /** When the scene starts in the rendered sequence, in seconds. */
  startSeconds: number;
  /** How long the scene is on screen, in seconds. */
  seconds: number;
};

export type SequenceBackgroundRecipe = {
  version: 2;
  sequenceId: string;
  topic: string;
  width: number;
  height: number;
  fps: number;
  crossfadeSeconds: number;
  totalSeconds: number;
  scenes: SequenceRecipeScene[];
};

export type SequenceBackgroundResult = {
  /** The rendered mp4. */
  path: string;
  /** What it drew, scene by scene. */
  recipe: SequenceBackgroundRecipe;
};

export type SequenceBackgroundOptions = {
  /** Directory the rendered file is written into. */
  temp: string;
  store: BackgroundStore;
  sequence: BackgroundSequence;
  width: number;
  height: number;
  fps?: number;
  signal?: AbortSignal;
};

/** The drift a plate gets: a slow push, which is the motion the store measures a plate under. */
const PLATE_DRIFT = 0.06;

function filterFor(kind: "plate" | "clip", width: number, height: number, seconds: number, fps: number): string {
  const scaleCrop = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`;
  if (kind === "clip") return `${scaleCrop},fps=${fps},trim=duration=${seconds.toFixed(3)},setpts=PTS-STARTPTS`;
  const frames = Math.max(2, Math.round(seconds * fps));
  const zoom = `zoompan=z='1+${PLATE_DRIFT}*on/${frames - 1}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${width}x${height}:fps=${fps}`;
  return `${scaleCrop},${zoom},fps=${fps},trim=duration=${seconds.toFixed(3)},setpts=PTS-STARTPTS`;
}

export async function renderSequenceBackground(options: SequenceBackgroundOptions): Promise<SequenceBackgroundResult> {
  const { temp, store, sequence, width, height, signal } = options;
  const fps = options.fps ?? 30;
  const ids = sequenceSceneIds(sequence);
  if (ids.length < 2) throw new Error("A background sequence needs at least two scenes.");

  const resolved = ids.map((id, index) => {
    const scene = sceneById(store, id);
    if (!scene) throw new Error("Background sequence names a scene the store does not hold: " + id);
    const seconds = sceneRenderSecondsFor(sequence, index);
    // The store's paths are repo-relative, which is how the worker and a proof run both read them.
    const file = path.isAbsolute(scene.path) ? scene.path : path.join(process.cwd(), scene.path);
    return { scene, file, seconds, index };
  });

  const args: string[] = ["-y", "-loglevel", "error"];
  for (const { scene, file, seconds } of resolved) {
    if (scene.kind === "clip") {
      args.push("-stream_loop", "-1", "-t", seconds.toFixed(3), "-i", file);
    } else {
      args.push("-loop", "1", "-framerate", String(fps), "-t", seconds.toFixed(3), "-i", file);
    }
  }

  const chain: string[] = [];
  resolved.forEach(({ scene, seconds }, index) => {
    chain.push(`[${index}:v]${filterFor(scene.kind, width, height, seconds, fps)}[s${index}]`);
  });

  const fade = BACKGROUND_CROSSFADE_SECONDS;
  let last = "s0";
  let elapsed = resolved[0].seconds;
  for (let index = 1; index < resolved.length; index += 1) {
    const offset = Math.max(0, elapsed - fade);
    chain.push(`[${last}][s${index}]xfade=transition=fade:duration=${fade}:offset=${offset.toFixed(3)}[x${index}]`);
    last = `x${index}`;
    elapsed = offset + resolved[index].seconds;
  }
  chain.push(`[${last}]format=yuv420p[out]`);

  const output = path.join(temp, `sequence-${sequence.id}.mp4`);
  args.push(
    "-filter_complex", chain.join(";"),
    "-map", "[out]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-pix_fmt", "yuv420p", "-r", String(fps), "-movflags", "+faststart", "-an",
    output,
  );
  await execFileAsync("ffmpeg", args, { maxBuffer: 32 * 1024 * 1024, signal });

  let start = 0;
  const scenes: SequenceRecipeScene[] = resolved.map(({ scene, seconds }, index) => {
    if (index > 0) start = Math.round((start + resolved[index - 1].seconds - fade) * 1000) / 1000;
    return {
      id: scene.id,
      kind: scene.kind,
      path: scene.path,
      sourcePlate: (scene as unknown as { sourcePlate?: string }).sourcePlate ?? null,
      startSeconds: start,
      seconds,
    };
  });

  const recipe: SequenceBackgroundRecipe = {
    version: 2,
    sequenceId: sequence.id,
    topic: sequence.topic,
    width,
    height,
    fps,
    crossfadeSeconds: fade,
    totalSeconds: sequenceDurationSeconds(sequence),
    scenes,
  };
  return { path: output, recipe };
}

/** Write the recipe beside a rendered film, so the film carries what it drew. */
export async function writeSequenceRecipe(filmPath: string, recipe: SequenceBackgroundRecipe): Promise<string> {
  const recipePath = filmPath.replace(/\.[^.]+$/, "") + ".recipe.json";
  await writeFile(recipePath, JSON.stringify(recipe, null, 2) + "\n", "utf8");
  return recipePath;
}
