/**
 * Deterministic plates: the abstract registers a library needs, rendered by the template
 * pipeline instead of bought from a generation provider.
 *
 * A calm recitation background does not need a generated scene. Rendering it costs nothing,
 * carries no third-party rights question, and lands in the same library table with the same
 * provenance, so the picker treats a plate and a generated scene alike and the saving is real
 * rather than theoretical.
 *
 * Two things make a plate what it is:
 *
 * - The palette is the composition preset of the category it belongs to, read at build time, so
 *   a plate cannot drift away from the look the renderer draws.
 * - The treatment is the mood's own geometry: axis, depth, band count and band weight. It exists
 *   because a mood is not a colour. `quran` calm and `quran` solemn share one palette, and if
 *   mood only changed a hex they would render as the same plate and the library would offer the
 *   editor two identical choices.
 */

import { resolveVideoComposition } from "./video-composition";
import type { SceneMood, SceneTopic } from "./scene-library-record";

export type PlateAxis = "vertical" | "horizontal" | "diagonal";

export type PlateTreatment = {
  /** Direction the field lightens across. */
  axis: PlateAxis;
  /** How far the panel colour moves toward white at the light end (0..1). */
  depth: number;
  /** How far the accent moves toward white for the travelling band (0..1). */
  glow: number;
  /** Band thickness in pixels. */
  bandHeight: number;
  /** Band opacity (0..1). */
  bandOpacity: number;
  /** How many bands travel across the frame at once. */
  bands: number;
  /** Seconds for one band to cross the frame. */
  period: number;
  /** Where the soft light pool sits, as a fraction of frame height. */
  poolY: number;
  /** How wide the pool is, as a fraction of frame width. */
  poolRadius: number;
  /** How bright the pool gets at its centre (0..1). */
  poolStrength: number;
};

/**
 * One treatment per mood, each visibly different from the others even when the palette is shared.
 *
 * calm is a soft vertical wash with a single slow band. solemn is a dim diagonal with three thin
 * bands, so it reads as a slow lattice rather than a wash. hopeful lightens far up the frame with
 * a wide soft band, the field itself rising. reflective is horizontal, warm is horizontal and
 * wider, dramatic is the darkest and tightest: four thin bands, diagonal, almost no lightening.
 */
export const PLATE_TREATMENTS: Record<SceneMood, PlateTreatment> = {
  calm: { axis: "vertical", depth: 0.42, glow: 0.55, bandHeight: 6, bandOpacity: 0.3, bands: 1, period: 6, poolY: 0.2, poolRadius: 1.0, poolStrength: 0.5 },
  solemn: { axis: "diagonal", depth: 0.24, glow: 0.3, bandHeight: 2, bandOpacity: 0.55, bands: 3, period: 9, poolY: 0.12, poolRadius: 0.42, poolStrength: 0.3 },
  hopeful: { axis: "vertical", depth: 0.62, glow: 0.7, bandHeight: 14, bandOpacity: 0.22, bands: 1, period: 7, poolY: 0.18, poolRadius: 0.75, poolStrength: 0.55 },
  reflective: { axis: "horizontal", depth: 0.38, glow: 0.45, bandHeight: 4, bandOpacity: 0.26, bands: 2, period: 8, poolY: 0.14, poolRadius: 0.52, poolStrength: 0.4 },
  warm: { axis: "horizontal", depth: 0.55, glow: 0.62, bandHeight: 10, bandOpacity: 0.24, bands: 1, period: 7, poolY: 0.2, poolRadius: 0.68, poolStrength: 0.5 },
  dramatic: { axis: "diagonal", depth: 0.18, glow: 0.25, bandHeight: 2, bandOpacity: 0.6, bands: 4, period: 10, poolY: 0.1, poolRadius: 0.34, poolStrength: 0.26 },
};

export type ScenePlateSpec = {
  id: string;
  topic: SceneTopic;
  mood: SceneMood;
  /** Kids is a composition preset of its own, addressed by audience rather than category. */
  audience?: "general" | "kids";
  label: string;
};

/**
 * Thirteen registers, which is every slot the studio's category and mood vocabulary can address
 * for an abstract background. A plate costs nothing to render, so covering the whole vocabulary
 * is cheaper than deciding which slots deserve one.
 */
export const SCENE_PLATE_SPECS: readonly ScenePlateSpec[] = [
  { id: "quran-calm", topic: "quran", mood: "calm", label: "لوحة تلاوة هادئة" },
  { id: "quran-solemn", topic: "quran", mood: "solemn", label: "لوحة تلاوة متأنية" },
  { id: "hadith-reflective", topic: "hadith", mood: "reflective", label: "لوحة حديث تدبّر" },
  { id: "hadith-warm", topic: "hadith", mood: "warm", label: "لوحة حديث دافئة" },
  { id: "dua-hopeful", topic: "dua", mood: "hopeful", label: "لوحة دعاء برجاء" },
  { id: "dua-calm", topic: "dua", mood: "calm", label: "لوحة دعاء هادئة" },
  { id: "adhkar-calm", topic: "adhkar", mood: "calm", label: "لوحة أذكار هادئة" },
  { id: "adhkar-solemn", topic: "adhkar", mood: "solemn", label: "لوحة أذكار متأنية" },
  { id: "story-dramatic", topic: "story", mood: "dramatic", label: "لوحة حكاية مشوّقة" },
  { id: "story-hopeful", topic: "story", mood: "hopeful", label: "لوحة حكاية برجاء" },
  { id: "kids-warm", topic: "kids", mood: "warm", audience: "kids", label: "لوحة أطفال دافئة" },
  { id: "general-reflective", topic: "general", mood: "reflective", label: "لوحة تدبّر عامة" },
  { id: "general-hopeful", topic: "general", mood: "hopeful", label: "لوحة أمل عامة" },
] as const;

export const PLATE_SECONDS = 6;
export const PLATE_FPS = 30;
/** The pool is built at this size and scaled up; the upscale is the blur. */
const POOL_WIDTH = 34;
const POOL_HEIGHT = 60;
/** Low grain, seeded so a re-render produces the same bytes and cannot duplicate a library row. */
const PLATE_GRAIN = 6;
const PLATE_GRAIN_SEED = 20261212;
export const PLATE_WIDTH = 1080;
export const PLATE_HEIGHT = 1920;

export function scenePlatePalette(spec: ScenePlateSpec): { panelHex: string; accentHex: string } {
  const composition = resolveVideoComposition({
    category: spec.topic,
    audience: spec.audience ?? "general",
    seed: spec.id,
    width: PLATE_WIDTH,
    height: PLATE_HEIGHT,
  });
  return { panelHex: composition.panelHex, accentHex: composition.accentHex };
}

/**
 * A plate is a soft field in the category's own colours, with one light pool drifting slowly
 * across it. It reads as motion under captions, never as a frozen frame, and carries no text so
 * it stays reusable.
 *
 * What the first two versions taught, both by rendering and looking:
 *
 * - a flat panel colour under a darkening overlay came out almost pure black at 1080p;
 * - a hard accent band across the frame reads as a scanline artifact, not as light, and a single
 *   sharp ellipse reads as a spotlight pasted onto a black screen;
 * - a mood that only changed a hex rendered the same plate as its sibling, because the palette is
 *   per category.
 *
 * So the depth comes from three soft layers and nothing sharp: a three-stop gradient in the
 * mood's axis, a wide elliptical pool built at 34x60 and scaled up (the interpolation is the
 * blur), and a light vignette with seeded grain. The pool drifts a few dozen pixels over the six
 * seconds, which is the frame motion.
 *
 * Grain is seeded: a plate's content hash is its identity in the library, so a re-render has to
 * produce the same bytes or a re-run would insert a duplicate row.
 */
export function scenePlateFfmpegArgs(spec: ScenePlateSpec, outPath: string): string[] {
  const { panelHex, accentHex } = scenePlatePalette(spec);
  const treatment = PLATE_TREATMENTS[spec.mood];
  // Brightened, not lightened toward white: a deep green taken 40% of the way to white turns
  // grey, and a grey field is the flat look this is meant to avoid.
  const light = brightenHex(panelHex, 1 + treatment.depth * 3.2);
  const mid = brightenHex(panelHex, 1 + treatment.depth * 1.25);
  const glow = lightenHex(accentHex, treatment.glow);
  const end = treatment.axis === "horizontal"
    ? `x1=${PLATE_WIDTH}:y1=0`
    : treatment.axis === "diagonal"
      ? `x1=${PLATE_WIDTH}:y1=${PLATE_HEIGHT}`
      : `x1=0:y1=${PLATE_HEIGHT}`;
  const field = [
    `gradients=s=${PLATE_WIDTH}x${PLATE_HEIGHT}:nb_colors=3:c0=0x${light}:c1=0x${mid}:c2=0x${panelHex}`,
    `x0=0:y0=0:${end}`,
    // speed=0: a static field. The default speed animates the gradient until it collapses to a
    // single colour, which is how the first version turned into a black frame at t=4s.
    `d=${PLATE_SECONDS}:r=${PLATE_FPS}:speed=0`,
  ].join(":");

  // The pool is built tiny and scaled up on purpose: the interpolation is the blur, so the
  // falloff cannot show an edge, which is what made the first pool look like a spotlight.
  const centreX = Math.round(POOL_WIDTH * 0.5);
  const centreY = Math.round(POOL_HEIGHT * treatment.poolY);
  const radiusX = Math.max(3, POOL_WIDTH * treatment.poolRadius);
  const radiusY = Math.max(4, POOL_HEIGHT * treatment.poolRadius * 0.55);
  // A slow drift is the plate's motion. It is a few pixels at pool size, tens at full size.
  const drift = (POOL_HEIGHT * 0.05).toFixed(2);
  const pool = [
    `geq=lum='${Math.round(treatment.poolStrength * 255)}*pow(max(0,1-hypot((X-${centreX})/${radiusX.toFixed(2)},(Y-${centreY}+${drift}*sin(2*PI*T/${PLATE_SECONDS}))/${radiusY.toFixed(2)})),1.5)':cb=128:cr=128`,
    "format=gray",
    `scale=${PLATE_WIDTH}:${PLATE_HEIGHT}:flags=bilinear`,
    "format=gray",
  ].join(",");
  const glowField = `color=c=0x${glow}:s=${PLATE_WIDTH}x${PLATE_HEIGHT}:r=${PLATE_FPS}:d=${PLATE_SECONDS}`;

  const filter = [
    `[1:v]${pool}[pool]`,
    `[2:v]format=rgba[glowc]`,
    `[glowc][pool]alphamerge[layer]`,
    `[0:v][layer]overlay=0:0:format=auto[lit]`,
    `[lit]vignette=angle=PI/7:mode=forward,noise=alls=${PLATE_GRAIN}:allf=t+u:all_seed=${PLATE_GRAIN_SEED},format=yuv420p[v]`,
  ].join(";");

  return [
    "-y",
    "-f", "lavfi", "-i", field,
    "-f", "lavfi", "-i", poolSource(),
    "-f", "lavfi", "-i", glowField,
    "-filter_complex", filter,
    "-map", "[v]",
    "-t", String(PLATE_SECONDS),
    "-an",
    "-c:v", "libx264",
    // veryfast: the content is a gradient with grain, so the slow presets buy nothing here, and a
    // thirteen-plate render has to finish inside one seed run.
    "-preset", "veryfast",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    outPath,
  ];
}

/** The pool's own source, as an input: its geq is applied at POOL size, not at 1080p. */
function poolSource(): string {
  return `nullsrc=s=${POOL_WIDTH}x${POOL_HEIGHT}:r=${PLATE_FPS}:d=${PLATE_SECONDS}`;
}

/**
 * Multiplies each channel by `factor` and clamps, so a dark colour brightens while keeping its
 * hue. Lightening toward white is what turned the first plate grey.
 */
export function brightenHex(hex: string, factor: number): string {
  const clean = hex.replace(/^#/, "");
  return [0, 2, 4]
    .map((index) => {
      const value = Math.min(255, Math.round(parseInt(clean.slice(index, index + 2), 16) * factor));
      return value.toString(16).padStart(2, "0").toUpperCase();
    })
    .join("");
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
