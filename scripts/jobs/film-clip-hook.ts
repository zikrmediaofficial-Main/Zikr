/**
 * The clip step, run at the end of a film's own render.
 *
 * Called once per finished film, after the film's own social row exists: the film's caption is read from
 * that row rather than rebuilt, so a clip carries the same credits the film publishes with, plus the line
 * that points at the film.
 *
 * What it writes is one render request per unit. The worker's existing clip path draws each one (its own
 * card plan, its own timing, the clip safe band), the existing upload stores it, and the existing publisher
 * holds it until the parent is approved. A second run writes nothing: every row carries an automation key
 * of `clip:<parent>:<from>-<to>`, which is unique.
 *
 * The master is downloaded to measure it. The worker has already uploaded the film and let its temporary
 * file go, and the measurement has to be of the bytes that were published, not of the intention.
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { canonicalPublicOrigin } from "@/lib/site";
import { resolveVideoComposition } from "@/features/videos/services/video-composition";
import { planFilmClipRequests, type FilmClipRequestRow } from "@/features/videos/services/film-clip-hook";
import type { QuranFilmAyah } from "@/features/videos/services/quran-ayah-pages";

const run = promisify(execFile);
const FPS = 30;
const WINDOW_SECONDS = 0.02;

export type FilmClipHookOutcome = {
  planned: number;
  written: number;
  refusals: Array<{ unitIndex: number | null; reason: string; detail: string }>;
  clipCount: number;
};

/** Mean absolute difference between consecutive text-mask frames, at 30 fps: where the card changes. */
async function measureCardChanges(file: string, crop: string): Promise<number[]> {
  const { stdout } = await run(
    "ffmpeg",
    ["-v", "error", "-nostdin", "-i", file, "-vf", crop + ",format=gray,lut=y='if(gt(val,185),255,0)',scale=96:92", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
    { encoding: "buffer", maxBuffer: 1024 * 1024 * 1024 } as never,
  );
  const raw = stdout as unknown as Buffer;
  const frameBytes = 96 * 92;
  const frames = Math.floor(raw.length / frameBytes);
  const changes: number[] = [];
  let previous = raw.subarray(0, frameBytes);
  for (let frame = 1; frame < frames; frame += 1) {
    const current = raw.subarray(frame * frameBytes, (frame + 1) * frameBytes);
    let sum = 0;
    for (let index = 0; index < frameBytes; index += 1) sum += Math.abs(current[index] - previous[index]);
    if (sum / frameBytes > 1.5) {
      const at = frame / FPS;
      if (!changes.length || at - changes[changes.length - 1] > 1) changes.push(at);
    }
    previous = current;
  }
  return changes;
}

/** 20 ms RMS over the film's own audio: where it is quiet enough to cut. */
async function measureEnvelope(file: string): Promise<number[]> {
  const { stdout } = await run(
    "ffmpeg",
    ["-v", "error", "-nostdin", "-i", file, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
    { encoding: "buffer", maxBuffer: 1024 * 1024 * 1024 } as never,
  );
  const raw = stdout as unknown as Buffer;
  const samples = Math.floor(raw.length / 2);
  const perWindow = Math.round(WINDOW_SECONDS * 8000);
  const envelope: number[] = [];
  for (let start = 0; start + perWindow <= samples; start += perWindow) {
    let sum = 0;
    for (let index = start; index < start + perWindow; index += 1) {
      const value = raw.readInt16LE(index * 2);
      sum += value * value;
    }
    envelope.push(Math.sqrt(sum / perWindow));
  }
  return envelope;
}

async function probeDuration(file: string): Promise<number> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], {
    encoding: "utf8",
  });
  return Number(String(stdout).trim());
}

async function download(url: string, target: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("the film's master could not be read: HTTP " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(target, bytes);
}

/**
 * Cuts one finished film into clip requests.
 *
 * A film whose master cannot be measured writes nothing and says so: a clip cut without the film's own
 * silence is a guess, and a guess here lands mid-verse.
 */
export async function queueFilmClipsForRequest(input: {
  requestId: string;
  title: string;
  category: string;
  audience: string;
  videoUrl: string;
  parentApprovalSnapshotHash: string;
  ayahs: readonly QuranFilmAyah[];
  compositionSeed: string;
  sourceHash: string | null;
  templateVersion: string | null;
  /** True when this request is itself a clip: a clip is not cut again. */
  isClip: boolean;
}): Promise<FilmClipHookOutcome> {
  const empty: FilmClipHookOutcome = { planned: 0, written: 0, refusals: [], clipCount: 0 };
  if (input.isClip) return empty;
  if (!input.ayahs.length) {
    return {
      ...empty,
      refusals: [
        {
          unitIndex: null,
          reason: "no_units",
          detail: "The film carries no ayahs in its own request, so its units are not known here and no cut is guessed.",
        },
      ],
    };
  }

  const workDir = await mkdtemp(path.join(tmpdir(), "film-clip-"));
  const masterPath = path.join(workDir, "master.mp4");
  try {
    await download(input.videoUrl, masterPath);
    const durationSeconds = await probeDuration(masterPath);
    // The film's own composition: same category, same audience, same seed the render used (`request.id`).
    // The seed's layout variant moves the panel, not the wrap, so the page plan here is the plan the film
    // was drawn with; if a template tuning ever moved the wrap, the card count would disagree with the
    // picture and the planner refuses the film rather than cutting it somewhere else.
    const composition = resolveVideoComposition({
      category: input.category,
      audience: input.audience,
      seed: input.compositionSeed,
      width: 1080,
      height: 1920,
    });
    // The film's card sits in the panel band the composition gives it; that is the region the text mask reads.
    const bandTop = Math.round(1920 * composition.panelY);
    const bandHeight = Math.round(1920 * composition.panelHeight);
    const crop = "crop=1080:" + bandHeight + ":0:" + bandTop;
    const cardChangesSeconds = await measureCardChanges(masterPath, crop);
    const envelope = await measureEnvelope(masterPath);

    // The film's own queue row carries the caption the film publishes with and the path its page is served
    // at. Both are read here rather than rebuilt: a clip's description has to say what the film's says, plus
    // the pointer, or the publish gate refuses it for missing the credits the film already has.
    const parentRows = await supabaseServerAdminRequest<Array<{ body: string | null; metadata: Record<string, unknown> | null }>>(
      "/rest/v1/social_publish_queue?content_id=eq." + encodeURIComponent(input.requestId) + "&select=body,metadata&limit=1",
    );
    const parentCaption = String(parentRows?.[0]?.body ?? "");
    const parentPath = typeof parentRows?.[0]?.metadata?.publicPath === "string" ? String(parentRows?.[0]?.metadata?.publicPath) : "";
    // The film's YouTube id does not exist yet at this moment - it is assigned when the film publishes - so
    // the pointer is the film's own page, which is the address that serves the full film from the first
    // minute and carries the YouTube link once there is one.
    const parentUrl = new URL(parentPath || "/videos", canonicalPublicOrigin()).toString();

    const result = planFilmClipRequests({
      parentRequestId: input.requestId,
      parentUrl: input.parentUrl,
      parentTitle: input.title,
      parentApprovalSnapshotHash: input.parentApprovalSnapshotHash,
      parentVideoUrl: input.videoUrl,
      category: input.category,
      audience: input.audience,
      ayahs: input.ayahs,
      durationSeconds,
      cardChangesSeconds,
      envelope,
      composition: { lineChars: composition.lineChars, linesPerPage: composition.linesPerPage },
      parentCaption,
    });

    let written = 0;
    for (const row of result.rows) {
      written += await writeClipRequest(row, input);
    }
    return { planned: result.rows.length, written, refusals: result.refusals, clipCount: result.rows.length };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** One render request per clip. The unique automation key is what makes a re-run write nothing. */
async function writeClipRequest(row: FilmClipRequestRow, parent: {
  sourceHash: string | null;
  templateVersion: string | null;
}): Promise<number> {
  try {
    const response = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/video_generation_requests?on_conflict=automation_key&select=id",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify([
          {
            status: "queued",
            category: row.category,
            title: row.title,
            duration: row.durationSeconds,
            automation_key: row.automationKey,
            source_hash: parent.sourceHash,
            template_version: parent.templateVersion,
            content: row.content,
          },
        ]),
      },
    );
    return Array.isArray(response) && response.length ? 1 : 0;
  } catch (error) {
    console.error("[film-clip-hook] Could not write clip request " + row.automationKey + ":", error);
    return 0;
  }
}
