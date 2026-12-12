/**
 * The visual element library: frames, rules, ornaments, textures, chips and cards, rendered from a
 * small set of shape primitives and the site's own palettes.
 *
 * The point is variety without drift. One hand, many pieces: the generator takes primitives and
 * palettes and enumerates the combinations, so a week of videos never repeats a frame while every
 * element still reads as belonging to the same family. The variation is recorded in the element's
 * id and its variant index rather than drawn at random, so the same library comes back every run
 * and an element that gets used can be named in a bug report.
 *
 * Three rules hold for everything here:
 *
 * - No text. Text is composed at render time by the template renderer, which knows the Arabic
 *   typography, the line breaking and the safe area. An element that carried its own words would
 *   be a second, worse typesetter.
 * - Transparent background. Every element has to sit over a plate, a generated background or a
 *   character composition without carrying its own field with it.
 * - Palette from the composition presets. The colours are read from the same presets the videos
 *   render with, so an element cannot drift away from the look of the video it lands in.
 */

import { resolveVideoComposition } from "./video-composition";
import { SCENE_MOODS, type SceneMood, type SceneTopic } from "./scene-library-record";

export const ELEMENT_FAMILIES = [
  "frame",
  "border",
  "divider",
  "corner-ornament",
  "texture",
  "pattern",
  "badge",
  "count-chip",
  "caption-plate",
  "title-plate",
  "opening-card",
  "closing-card",
  "transition-card",
  "end-card",
] as const;
export type ElementFamily = (typeof ELEMENT_FAMILIES)[number];

/** Size families, so a caller asks for a role rather than a pixel count. */
export const ELEMENT_SIZES = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1350 },
  band: { width: 1080, height: 360 },
} as const;
export type ElementSizeFamily = keyof typeof ELEMENT_SIZES;

/** Which size family each family of element is built in. */
const FAMILY_SIZES: Record<ElementFamily, ElementSizeFamily[]> = {
  frame: ["story", "square"],
  border: ["story", "square"],
  divider: ["band"],
  "corner-ornament": ["square"],
  texture: ["story"],
  pattern: ["story", "square"],
  badge: ["square"],
  "count-chip": ["band"],
  "caption-plate": ["band", "portrait"],
  "title-plate": ["band"],
  "opening-card": ["story"],
  "closing-card": ["story"],
  "transition-card": ["story"],
  "end-card": ["story"],
};

/**
 * The primitives. A family draws itself with a subset of these and nothing else, which is what
 * makes a set of three hundred elements read as one hand.
 */
export const ELEMENT_PRIMITIVES = [
  "rule",
  "double-rule",
  "arch",
  "rounded-panel",
  "diamond",
  "chevron",
  "dot",
  "lattice",
  "stipple",
  "tick",
] as const;
export type ElementPrimitive = (typeof ELEMENT_PRIMITIVES)[number];

/** The palette keys an element can be drawn in: one per composition preset. */
export const ELEMENT_PALETTES: readonly SceneTopic[] = [
  "quran",
  "hadith",
  "dua",
  "adhkar",
  "story",
  "kids",
  "general",
] as const;

export type ElementPalette = { panelHex: string; accentHex: string; lightHex: string; deepHex: string };

export type SceneElement = {
  id: string;
  family: ElementFamily;
  sizeFamily: ElementSizeFamily;
  width: number;
  height: number;
  palette: SceneTopic;
  mood: SceneMood;
  variant: number;
  primitives: ElementPrimitive[];
  /** Provenance, the same shape a plate or a captured scene carries. */
  origin: "system:element";
  hasBurnedText: false;
  transparent: true;
  svg: string;
};

export function elementPalette(palette: SceneTopic): ElementPalette {
  const composition = resolveVideoComposition({
    category: palette,
    audience: palette === "kids" ? "kids" : "general",
    seed: `element-${palette}`,
    width: 1080,
    height: 1920,
  });
  return {
    panelHex: composition.panelHex,
    accentHex: composition.accentHex,
    lightHex: mixHex(composition.accentHex, "FFFFFF", 0.35),
    deepHex: mixHex(composition.panelHex, "000000", 0.4),
  };
}

/** Mixes two hex colours, `amount` of the way from the first to the second. */
export function mixHex(from: string, to: string, amount: number): string {
  const a = from.replace(/^#/, "");
  const b = to.replace(/^#/, "");
  const channel = (index: number) => {
    const left = parseInt(a.slice(index, index + 2), 16);
    const right = parseInt(b.slice(index, index + 2), 16);
    return Math.round(left + (right - left) * Math.min(1, Math.max(0, amount)))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  };
  return `${channel(0)}${channel(2)}${channel(4)}`;
}

const hex = (value: string) => `#${value.replace(/^#/, "")}`;

/** Every variant of every family, drawn on a transparent field. */
export function buildElementSet(): SceneElement[] {
  const elements: SceneElement[] = [];
  for (const family of ELEMENT_FAMILIES) {
    for (const palette of ELEMENT_PALETTES) {
      for (const sizeFamily of FAMILY_SIZES[family]) {
        const { width, height } = ELEMENT_SIZES[sizeFamily];
        const variants = VARIANT_COUNT[family];
        for (let variant = 0; variant < variants; variant += 1) {
          const mood = SCENE_MOODS[(ELEMENT_PALETTES.indexOf(palette) + variant) % SCENE_MOODS.length];
          const id = `${family}-${palette}-${sizeFamily}-v${variant + 1}`;
          elements.push({
            id,
            family,
            sizeFamily,
            width,
            height,
            palette,
            mood,
            variant,
            primitives: FAMILY_PRIMITIVES[family],
            origin: "system:element",
            hasBurnedText: false,
            transparent: true,
            svg: renderElement({ family, width, height, palette: elementPalette(palette), variant }),
          });
        }
      }
    }
  }
  return elements;
}

const VARIANT_COUNT: Record<ElementFamily, number> = {
  frame: 3,
  border: 2,
  divider: 4,
  "corner-ornament": 4,
  texture: 4,
  pattern: 4,
  badge: 4,
  "count-chip": 3,
  "caption-plate": 3,
  "title-plate": 3,
  "opening-card": 3,
  "closing-card": 3,
  "transition-card": 3,
  "end-card": 3,
};

const FAMILY_PRIMITIVES: Record<ElementFamily, ElementPrimitive[]> = {
  frame: ["rule", "double-rule", "arch"],
  border: ["dot", "tick"],
  divider: ["rule", "diamond", "chevron", "dot"],
  "corner-ornament": ["arch", "chevron", "dot", "tick"],
  texture: ["dot", "stipple", "rule", "lattice"],
  pattern: ["lattice", "diamond", "chevron", "dot"],
  badge: ["rounded-panel", "arch", "diamond", "dot"],
  "count-chip": ["rounded-panel", "diamond", "tick"],
  "caption-plate": ["rounded-panel", "tick", "rule"],
  "title-plate": ["rule", "double-rule", "tick"],
  "opening-card": ["arch", "double-rule", "lattice"],
  "closing-card": ["arch", "rule", "dot"],
  "transition-card": ["chevron", "double-rule", "diamond"],
  "end-card": ["arch", "double-rule", "lattice"],
};

type RenderInput = {
  family: ElementFamily;
  width: number;
  height: number;
  palette: ElementPalette;
  variant: number;
};

/**
 * One renderer per family. Each draws with the primitives, in the palette, on nothing: the
 * `<svg>` carries no background rectangle at all, which is what makes it composable.
 */
function renderElement({ family, width, height, palette, variant }: RenderInput): string {
  const accent = hex(palette.accentHex);
  const light = hex(palette.lightHex);
  const body = FAMILY_RENDERERS[family]({ width, height, accent, light, variant });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
}

type Draw = { width: number; height: number; accent: string; light: string; variant: number };

const inset = (w: number, h: number, amount: number) => ({ x: amount, y: amount, w: w - amount * 2, h: h - amount * 2 });

const FAMILY_RENDERERS: Record<ElementFamily, (draw: Draw) => string> = {
  frame: ({ width, height, accent, light, variant }) => {
    const box = inset(width, height, Math.round(width * 0.05));
    const r = Math.round(width * 0.03);
    if (variant === 0) {
      return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${r}" fill="none" stroke="${accent}" stroke-width="4" stroke-opacity="0.9"/>`;
    }
    if (variant === 1) {
      const inner = inset(width, height, Math.round(width * 0.062));
      return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${r}" fill="none" stroke="${accent}" stroke-width="6" stroke-opacity="0.85"/><rect x="${inner.x}" y="${inner.y}" width="${inner.w}" height="${inner.h}" rx="${Math.round(r * 0.7)}" fill="none" stroke="${light}" stroke-width="2" stroke-opacity="0.55"/>`;
    }
    // Arch-topped frame: a rectangle whose top edge becomes a pointed arch.
    const apex = box.y + Math.round(box.h * 0.18);
    const path = `M${box.x} ${box.y + box.h} L${box.x} ${apex} Q${box.x} ${box.y} ${box.x + box.w / 2} ${box.y} Q${box.x + box.w} ${box.y} ${box.x + box.w} ${apex} L${box.x + box.w} ${box.y + box.h}`;
    return `<path d="${path}" fill="none" stroke="${accent}" stroke-width="5" stroke-opacity="0.9" stroke-linejoin="round"/>`;
  },

  border: ({ width, height, accent, variant }) => {
    const box = inset(width, height, Math.round(width * 0.04));
    if (variant === 0) {
      return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.8" stroke-dasharray="14 18" stroke-linecap="round"/>`;
    }
    const ticks: string[] = [];
    const step = Math.round(width / 16);
    for (let x = box.x; x <= box.x + box.w; x += step) {
      ticks.push(`<rect x="${x}" y="${box.y}" width="3" height="14" fill="${accent}" fill-opacity="0.8"/><rect x="${x}" y="${box.y + box.h - 14}" width="3" height="14" fill="${accent}" fill-opacity="0.8"/>`);
    }
    return ticks.join("");
  },

  divider: ({ width, height, accent, light, variant }) => {
    const y = Math.round(height / 2);
    const left = Math.round(width * 0.08);
    const right = width - left;
    const middle = Math.round(width / 2);
    if (variant === 0) {
      return `<rect x="${left}" y="${y - 2}" width="${right - left}" height="4" fill="${accent}" fill-opacity="0.85"/><path d="M${middle} ${y - 26} L${middle + 26} ${y} L${middle} ${y + 26} L${middle - 26} ${y} Z" fill="${accent}" fill-opacity="0.95"/>`;
    }
    if (variant === 1) {
      const dots = [0, 1, 2].map((index) => `<circle cx="${middle + (index - 1) * 46}" cy="${y}" r="${index === 1 ? 10 : 6}" fill="${light}" fill-opacity="0.9"/>`);
      return `<rect x="${left}" y="${y - 1}" width="${middle - left - 90}" height="2" fill="${accent}" fill-opacity="0.7"/><rect x="${middle + 90}" y="${y - 1}" width="${right - middle - 90}" height="2" fill="${accent}" fill-opacity="0.7"/>${dots.join("")}`;
    }
    if (variant === 2) {
      const chevrons: string[] = [];
      const step = 34;
      for (let x = left; x < right; x += step) {
        chevrons.push(`<path d="M${x} ${y + 12} L${x + step / 2} ${y - 12} L${x + step} ${y + 12}" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.75" stroke-linecap="round"/>`);
      }
      return chevrons.join("");
    }
    const dots: string[] = [];
    for (let x = left; x <= right; x += 22) {
      dots.push(`<circle cx="${x}" cy="${y}" r="4" fill="${accent}" fill-opacity="0.8"/>`);
    }
    return dots.join("");
  },

  "corner-ornament": ({ width, height, accent, light, variant }) => {
    const size = Math.round(width * 0.28);
    const o = Math.round(width * 0.06);
    if (variant === 0) {
      return `<path d="M${o} ${o + size} Q${o} ${o} ${o + size} ${o}" fill="none" stroke="${accent}" stroke-width="5" stroke-opacity="0.9"/><path d="M${o + 22} ${o + size - 14} Q${o + 22} ${o + 22} ${o + size - 14} ${o + 22}" fill="none" stroke="${light}" stroke-width="2" stroke-opacity="0.6"/>`;
    }
    if (variant === 1) {
      const chevrons: string[] = [];
      for (let index = 0; index < 3; index += 1) {
        const pad = o + index * 26;
        chevrons.push(`<path d="M${pad} ${pad + 54} L${pad + 54} ${pad} M${pad} ${pad + 96} L${pad + 96} ${pad}" fill="none" stroke="${accent}" stroke-width="4" stroke-opacity="${0.9 - index * 0.22}" stroke-linecap="round"/>`);
      }
      return chevrons.join("");
    }
    if (variant === 2) {
      const dots: string[] = [];
      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 3 - row; col += 1) {
          dots.push(`<circle cx="${o + col * 30}" cy="${o + row * 30}" r="${row === 0 && col === 0 ? 12 : 7}" fill="${accent}" fill-opacity="${0.95 - (row + col) * 0.12}"/>`);
        }
      }
      return dots.join("");
    }
    return `<path d="M${o} ${o} L${o + size} ${o} M${o} ${o} L${o} ${o + size}" fill="none" stroke="${accent}" stroke-width="6" stroke-opacity="0.9" stroke-linecap="round"/><rect x="${o}" y="${o}" width="16" height="16" fill="${light}" fill-opacity="0.8" transform="rotate(45 ${o + 8} ${o + 8})"/>`;
  },

  texture: ({ width, height, accent, variant }) => {
    if (variant === 0) {
      const dots: string[] = [];
      for (let y = 24; y < height; y += 48) {
        for (let x = 24; x < width; x += 48) {
          dots.push(`<circle cx="${x}" cy="${y}" r="3" fill="${accent}" fill-opacity="0.42"/>`);
        }
      }
      return dots.join("");
    }
    if (variant === 1) {
      const marks: string[] = [];
      let seed = 7;
      const next = () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed / 2147483648;
      };
      for (let index = 0; index < 900; index += 1) {
        const x = Math.round(next() * width);
        const y = Math.round(next() * height);
        marks.push(`<circle cx="${x}" cy="${y}" r="${(2 + next() * 3).toFixed(1)}" fill="${accent}" fill-opacity="${(0.18 + next() * 0.28).toFixed(2)}"/>`);
      }
      return marks.join("");
    }
    if (variant === 2) {
      const lines: string[] = [];
      for (let y = 20; y < height; y += 26) {
        lines.push(`<rect x="0" y="${y}" width="${width}" height="2" fill="${accent}" fill-opacity="0.28"/>`);
      }
      return lines.join("");
    }
    const hatch: string[] = [];
    for (let offset = -height; offset < width; offset += 34) {
      hatch.push(`<rect x="${offset}" y="0" width="2" height="${height * 2}" fill="${accent}" fill-opacity="0.22" transform="rotate(28 ${offset} 0)"/>`);
    }
    return hatch.join("");
  },

  pattern: ({ width, height, accent, light, variant }) => {
    const cell = 126;
    const marks: string[] = [];
    for (let y = cell / 2; y < height; y += cell) {
      for (let x = cell / 2; x < width; x += cell) {
        if (variant === 0) {
          // Eight-point star: two squares, one rotated.
          marks.push(`<rect x="${x - 29}" y="${y - 29}" width="58" height="58" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.62"/><rect x="${x - 29}" y="${y - 29}" width="58" height="58" fill="none" stroke="${light}" stroke-width="2" stroke-opacity="0.5" transform="rotate(45 ${x} ${y})"/>`);
        } else if (variant === 1) {
          marks.push(`<path d="M${x} ${y - 34} L${x + 34} ${y} L${x} ${y + 34} L${x - 34} ${y} Z" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.62"/>`);
        } else if (variant === 2) {
          marks.push(`<path d="M${x - 34} ${y + 26} L${x} ${y - 26} L${x + 34} ${y + 26}" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.6" stroke-linecap="round"/>`);
        } else {
          marks.push(`<circle cx="${x}" cy="${y}" r="26" fill="none" stroke="${accent}" stroke-width="2" stroke-opacity="0.55"/><circle cx="${x}" cy="${y}" r="7" fill="${light}" fill-opacity="0.6"/>`);
        }
      }
    }
    return marks.join("");
  },

  badge: ({ width, height, accent, light, variant }) => {
    const cx = width / 2;
    const cy = height / 2;
    const r = Math.round(width * 0.34);
    if (variant === 0) {
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="5" stroke-opacity="0.9"/><circle cx="${cx}" cy="${cy}" r="${r - 18}" fill="none" stroke="${light}" stroke-width="2" stroke-opacity="0.5"/>`;
    }
    if (variant === 1) {
      return `<path d="M${cx - r} ${cy - r * 0.8} Q${cx} ${cy - r * 1.25} ${cx + r} ${cy - r * 0.8} L${cx + r} ${cy + r * 0.4} Q${cx} ${cy + r * 1.2} ${cx - r} ${cy + r * 0.4} Z" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="5" stroke-opacity="0.9"/>`;
    }
    if (variant === 2) {
      const points: string[] = [];
      const steps = 16;
      for (let index = 0; index < steps; index += 1) {
        const angle = (index / steps) * Math.PI * 2;
        const radius = index % 2 === 0 ? r : r * 0.82;
        points.push(`${(cx + Math.cos(angle) * radius).toFixed(1)},${(cy + Math.sin(angle) * radius).toFixed(1)}`);
      }
      return `<polygon points="${points.join(" ")}" fill="${accent}" fill-opacity="0.15" stroke="${accent}" stroke-width="4" stroke-opacity="0.9"/>`;
    }
    return `<rect x="${cx - r}" y="${cy - r * 0.7}" width="${r * 2}" height="${r * 1.4}" rx="${r * 0.35}" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="5" stroke-opacity="0.9"/>`;
  },

  "count-chip": ({ width, height, accent, light, variant }) => {
    const h = Math.round(height * 0.42);
    const y = Math.round((height - h) / 2);
    const w = Math.round(width * 0.3);
    const x = Math.round((width - w) / 2);
    if (variant === 0) {
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="4" stroke-opacity="0.9"/>`;
    }
    if (variant === 1) {
      const points = `${x + h / 2},${y} ${x + w - h / 2},${y} ${x + w},${y + h / 2} ${x + w - h / 2},${y + h} ${x + h / 2},${y + h} ${x},${y + h / 2}`;
      return `<polygon points="${points}" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="4" stroke-opacity="0.9"/>`;
    }
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.round(h * 0.22)}" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="4" stroke-opacity="0.9"/><rect x="${x + 12}" y="${y + 12}" width="${w - 24}" height="${h - 24}" rx="${Math.round(h * 0.16)}" fill="none" stroke="${light}" stroke-width="2" stroke-opacity="0.45"/>`;
  },

  "caption-plate": ({ width, height, accent, light, variant }) => {
    const box = { x: Math.round(width * 0.06), y: Math.round(height * 0.1), w: Math.round(width * 0.88), h: Math.round(height * 0.8) };
    const r = Math.round(height * 0.06);
    if (variant === 0) {
      return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${r}" fill="#000000" fill-opacity="0.32" stroke="${accent}" stroke-width="2" stroke-opacity="0.5"/>`;
    }
    if (variant === 1) {
      const tick = 26;
      const corners = [
        [box.x, box.y, 1, 1],
        [box.x + box.w, box.y, -1, 1],
        [box.x, box.y + box.h, 1, -1],
        [box.x + box.w, box.y + box.h, -1, -1],
      ]
        .map(([x, y, sx, sy]) => `<path d="M${x} ${y + sy * tick} L${x} ${y} L${x + sx * tick} ${y}" fill="none" stroke="${accent}" stroke-width="4" stroke-opacity="0.9"/>`)
        .join("");
      return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="#000000" fill-opacity="0.28"/>${corners}`;
    }
    return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${r}" fill="#000000" fill-opacity="0.3"/><rect x="${box.x + 24}" y="${box.y + 18}" width="${box.w - 48}" height="3" fill="${light}" fill-opacity="0.7"/>`;
  },

  "title-plate": ({ width, height, accent, light, variant }) => {
    const box = { x: Math.round(width * 0.08), y: Math.round(height * 0.24), w: Math.round(width * 0.84), h: Math.round(height * 0.52) };
    if (variant === 0) {
      return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${Math.round(box.h * 0.2)}" fill="#000000" fill-opacity="0.34"/><rect x="${box.x + 40}" y="${box.y + box.h - 26}" width="${box.w - 80}" height="5" fill="${accent}" fill-opacity="0.85"/>`;
    }
    if (variant === 1) {
      return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="#000000" fill-opacity="0.3"/><rect x="${box.x - 14}" y="${box.y + 20}" width="6" height="${box.h - 40}" fill="${accent}" fill-opacity="0.9"/><rect x="${box.x + box.w + 8}" y="${box.y + 20}" width="6" height="${box.h - 40}" fill="${accent}" fill-opacity="0.9"/>`;
    }
    return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="#000000" fill-opacity="0.3"/><rect x="${box.x + 30}" y="${box.y + box.h - 34}" width="${box.w - 60}" height="4" fill="${accent}" fill-opacity="0.85"/><rect x="${box.x + 70}" y="${box.y + box.h - 22}" width="${box.w - 140}" height="2" fill="${light}" fill-opacity="0.6"/>`;
  },

  "opening-card": ({ width, height, accent, light, variant }) => FAMILY_RENDERERS.frame({ width, height, accent, light, variant }),
  "closing-card": ({ width, height, accent, light, variant }) => FAMILY_RENDERERS.frame({ width, height, accent, light, variant }),
  "end-card": ({ width, height, accent, light, variant }) => FAMILY_RENDERERS.frame({ width, height, accent, light, variant }),
  "transition-card": ({ width, height, accent, light, variant }) => {
    // A transition card is a divider scaled to the full frame: the same hand, a different job.
    const marks: string[] = [];
    const step = 90;
    for (let y = Math.round(height * 0.42); y < height * 0.58; y += step) {
      for (let x = 0; x < width; x += step) {
        if (variant === 0) {
          marks.push(`<path d="M${x + 20} ${y + 40} L${x + 45} ${y} L${x + 70} ${y + 40}" fill="none" stroke="${accent}" stroke-width="4" stroke-opacity="0.55"/>`);
        } else if (variant === 1) {
          marks.push(`<rect x="${x + 10}" y="${y}" width="${step - 40}" height="2" fill="${accent}" fill-opacity="0.4"/><rect x="${x + 10}" y="${y + 12}" width="${step - 40}" height="2" fill="${light}" fill-opacity="0.28"/>`);
        } else {
          marks.push(`<path d="M${x + 45} ${y} L${x + 75} ${y + 30} L${x + 45} ${y + 60} L${x + 15} ${y + 30} Z" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.45"/>`);
        }
      }
    }
    return marks.join("");
  },
};

/** Counts per family, which is what a coverage report is made of. */
export function elementCountsByFamily(elements: SceneElement[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const element of elements) {
    counts[element.family] = (counts[element.family] ?? 0) + 1;
  }
  return counts;
}
