/**
 * Deterministic plates: the abstract registers a library needs, rendered by the template
 * pipeline instead of bought from a generation provider.
 *
 * A calm recitation background does not need a generated scene. Rendering it costs nothing,
 * carries no third-party rights question, and lands in the same library table with the same
 * provenance, so the picker treats a plate and a generated scene alike and the saving is real
 * rather than theoretical.
 *
 * The palette of each plate is the composition preset of the category it belongs to, read at
 * build time, so a plate cannot drift away from the look the renderer draws.
 */

import { resolveVideoComposition } from "./video-composition";

export const SCENE_PLATE_SPECS = [
  { id: "quran-calm", topic: "quran", mood: "calm", label: "لوحة تلاوة هادئة" },
  { id: "quran-solemn", topic: "quran", mood: "solemn", label: "لوحة تلاوة متأنية" },
  { id: "dua-hopeful", topic: "dua", mood: "hopeful", label: "لوحة دعاء برجاء" },
  { id: "adhkar-calm", topic: "adhkar", mood: "calm", label: "لوحة أذكار هادئة" },
] as const;

export type ScenePlateSpec = (typeof SCENE_PLATE_SPECS)[number];

export const PLATE_SECONDS = 6;
export const PLATE_WIDTH = 1080;
export const PLATE_HEIGHT = 1920;

export function scenePlatePalette(spec: ScenePlateSpec): { panelHex: string; accentHex: string } {
  const composition = resolveVideoComposition({
    category: spec.topic,
    seed: spec.id,
    width: PLATE_WIDTH,
    height: PLATE_HEIGHT,
  });
  return { panelHex: composition.panelHex, accentHex: composition.accentHex };
}

/**
 * A plate is a slow vertical gradient in the category's own colours with the accent drawn as a
 * thin moving band: it reads as motion under captions, never as a frozen frame, and it carries
 * no text so it stays reusable.
 *
 * The first attempt drew the panel colour as a flat field under a darkening overlay and came out
 * almost pure black in the rendered frame; a plate that dark would have flattened every video it
 * was used in. The gradient is built from the accent and a lightened panel instead, and the
 * result is checked by eye before the plate is allowed into the library.
 */
export function scenePlateFfmpegArgs(spec: ScenePlateSpec, outPath: string): string[] {
  const { panelHex, accentHex } = scenePlatePalette(spec);
  const seconds = PLATE_SECONDS;
  const deep = lightenHex(panelHex, 0.45);
  const glow = lightenHex(accentHex, 0.55);
  const gradient = [
    `gradients=s=${PLATE_WIDTH}x${PLATE_HEIGHT}:c0=0x${deep}:c1=0x${panelHex}`,
    `x0=0:y0=0:x1=0:y1=${PLATE_HEIGHT}`,
    // speed=0: a static field. The default speed animates the gradient until it collapses to a
    // single colour, which is how the first version turned into a black frame at t=4s.
    "d=" + seconds + ":r=30:speed=0",
  ].join(":");
  const filter = [
    // One moving accent band is the whole motion: it gives the frame-diversity check something
    // real to see without drawing the eye away from the narration. The darkening overlay the
    // first version drew across the top edge showed up as a seam in the rendered frame.
    `drawbox=x=0:y='(t/${seconds})*${PLATE_HEIGHT}':w=${PLATE_WIDTH}:h=6:color=0x${glow}@0.30:t=fill`,
    "format=yuv420p",
  ].join(",");
  return [
    "-y",
    "-f", "lavfi",
    "-i", gradient,
    "-vf", filter,
    "-t", String(seconds),
    "-an",
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    outPath,
  ];
}

/** Lightens a hex colour toward white by `amount` (0..1), so plates are not flat black. */
export function lightenHex(hex: string, amount: number): string {
  const clean = hex.replace(/^#/, "");
  const channels = [0, 2, 4].map((index) => parseInt(clean.slice(index, index + 2), 16));
  return channels
    .map((channel) => {
      const value = Math.round(channel + (255 - channel) * Math.min(1, Math.max(0, amount)));
      return value.toString(16).padStart(2, "0").toUpperCase();
    })
    .join("");
}
