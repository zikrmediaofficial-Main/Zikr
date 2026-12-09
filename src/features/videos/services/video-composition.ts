export type VideoCompositionKey = "quran" | "hadith" | "dua" | "adhkar" | "story" | "kids" | "editorial";
export type VideoCameraPath = "center" | "left-to-right" | "right-to-left" | "top-to-bottom" | "bottom-to-top";

type CompositionPreset = {
  key: VideoCompositionKey;
  accentHex: string;
  accentAss: string;
  panelHex: string;
  panelOpacity: number;
  panelX: number;
  panelY: number;
  panelWidth: number;
  panelHeight: number;
  lineCharsVertical: number;
  lineCharsHorizontal: number;
  linesPerPageVertical: number;
  linesPerPageHorizontal: number;
  titleSizeVertical: number;
  titleSizeHorizontal: number;
  bodySizeVertical: number;
  bodySizeHorizontal: number;
  bodyY: number;
  contrast: number;
  saturation: number;
};

export type VideoCompositionProfile = CompositionPreset & {
  width: number;
  height: number;
  isVertical: boolean;
  panelLeft: number;
  panelTop: number;
  panelPixelWidth: number;
  panelPixelHeight: number;
  bodyX: number;
  bodyAnchorY: number;
  titleY: number;
  accentThickness: number;
  lineChars: number;
  linesPerPage: number;
  titleFontSize: number;
  bodyFontSize: number;
  cameraPath: VideoCameraPath;
  zoomIncrement: number;
  fontFamily: "Noto Naskh Arabic" | "Noto Sans Arabic";
  captionStyle: "classic" | "minimal" | "boxed";
  sourceCardStyle: "standard" | "compact";
};

const PRESETS: Record<VideoCompositionKey, CompositionPreset> = {
  quran: {
    key: "quran",
    accentHex: "EFD39A",
    accentAss: "&H009AD3EF",
    panelHex: "06130F",
    panelOpacity: 0.62,
    panelX: 0.095, panelY: 0.295, panelWidth: 0.81, panelHeight: 0.43,
    lineCharsVertical: 26, lineCharsHorizontal: 48,
    linesPerPageVertical: 3, linesPerPageHorizontal: 2,
    titleSizeVertical: 48, titleSizeHorizontal: 39,
    bodySizeVertical: 64, bodySizeHorizontal: 50,
    bodyY: 0.515, contrast: 1.10, saturation: 1.04,
  },
  hadith: {
    key: "hadith",
    accentHex: "D8C8A6",
    accentAss: "&H00A6C8D8",
    panelHex: "0C1421",
    panelOpacity: 0.66,
    panelX: 0.08, panelY: 0.32, panelWidth: 0.84, panelHeight: 0.39,
    lineCharsVertical: 31, lineCharsHorizontal: 56,
    linesPerPageVertical: 3, linesPerPageHorizontal: 2,
    titleSizeVertical: 45, titleSizeHorizontal: 37,
    bodySizeVertical: 54, bodySizeHorizontal: 45,
    bodyY: 0.515, contrast: 1.12, saturation: 0.96,
  },
  dua: {
    key: "dua",
    accentHex: "F2B9CC",
    accentAss: "&H00CCB9F2",
    panelHex: "1A101C",
    panelOpacity: 0.63,
    panelX: 0.09, panelY: 0.285, panelWidth: 0.82, panelHeight: 0.455,
    lineCharsVertical: 28, lineCharsHorizontal: 51,
    linesPerPageVertical: 3, linesPerPageHorizontal: 2,
    titleSizeVertical: 47, titleSizeHorizontal: 39,
    bodySizeVertical: 59, bodySizeHorizontal: 48,
    bodyY: 0.515, contrast: 1.08, saturation: 1.06,
  },
  adhkar: {
    key: "adhkar",
    accentHex: "B8E7C6",
    accentAss: "&H00C6E7B8",
    panelHex: "071A18",
    panelOpacity: 0.60,
    panelX: 0.08, panelY: 0.335, panelWidth: 0.84, panelHeight: 0.36,
    lineCharsVertical: 30, lineCharsHorizontal: 54,
    linesPerPageVertical: 3, linesPerPageHorizontal: 2,
    titleSizeVertical: 45, titleSizeHorizontal: 37,
    bodySizeVertical: 58, bodySizeHorizontal: 47,
    bodyY: 0.515, contrast: 1.10, saturation: 1.08,
  },
  story: {
    key: "story",
    accentHex: "F0C98B",
    accentAss: "&H008BC9F0",
    panelHex: "0D101A",
    panelOpacity: 0.69,
    panelX: 0.075, panelY: 0.345, panelWidth: 0.85, panelHeight: 0.415,
    lineCharsVertical: 32, lineCharsHorizontal: 58,
    linesPerPageVertical: 3, linesPerPageHorizontal: 2,
    titleSizeVertical: 46, titleSizeHorizontal: 38,
    bodySizeVertical: 53, bodySizeHorizontal: 44,
    bodyY: 0.545, contrast: 1.13, saturation: 1.03,
  },
  kids: {
    key: "kids",
    accentHex: "A9E6D0",
    accentAss: "&H00D0E6A9",
    panelHex: "071D2A",
    panelOpacity: 0.66,
    panelX: 0.07, panelY: 0.315, panelWidth: 0.86, panelHeight: 0.405,
    lineCharsVertical: 31, lineCharsHorizontal: 56,
    linesPerPageVertical: 3, linesPerPageHorizontal: 2,
    titleSizeVertical: 44, titleSizeHorizontal: 36,
    bodySizeVertical: 50, bodySizeHorizontal: 42,
    bodyY: 0.515, contrast: 1.09, saturation: 1.08,
  },
  editorial: {
    key: "editorial",
    accentHex: "E8D8B4",
    accentAss: "&H00B4D8E8",
    panelHex: "081411",
    panelOpacity: 0.64,
    panelX: 0.085, panelY: 0.32, panelWidth: 0.83, panelHeight: 0.40,
    lineCharsVertical: 30, lineCharsHorizontal: 55,
    linesPerPageVertical: 3, linesPerPageHorizontal: 2,
    titleSizeVertical: 46, titleSizeHorizontal: 38,
    bodySizeVertical: 55, bodySizeHorizontal: 46,
    bodyY: 0.52, contrast: 1.10, saturation: 1.02,
  },
};

function stableIndex(seed: string, length: number): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % Math.max(1, length);
}

function compositionKey(category: string, audience: unknown): VideoCompositionKey {
  if (audience === "kids") return "kids";
  const normalized = category.trim().toLowerCase();
  if (normalized === "quran") return "quran";
  if (normalized === "hadith") return "hadith";
  if (normalized === "dua") return "dua";
  if (normalized === "adhkar") return "adhkar";
  if (normalized === "story" || normalized === "stories") return "story";
  return "editorial";
}

export function resolveVideoComposition(input: {
  category: string;
  audience?: unknown;
  seed: string;
  width: number;
  height: number;
  template?: {
    fontPreset?: "auto" | "naskh" | "sans";
    palette?: "template" | "gold" | "emerald" | "monochrome";
    safeArea?: "standard" | "wide";
    captionStyle?: "classic" | "minimal" | "boxed";
    sourceCardStyle?: "standard" | "compact";
  };
}): VideoCompositionProfile {
  const isVertical = input.height >= input.width;
  const width = Math.max(1, Math.floor(input.width));
  const height = Math.max(1, Math.floor(input.height));
  const preset = { ...PRESETS[compositionKey(input.category, input.audience)] };
  const template = input.template ?? {};
  const layoutVariant = stableIndex(`${input.seed}:layout`, 4);
  if (layoutVariant === 1) {
    preset.panelX = Math.min(0.12, preset.panelX + 0.012);
    preset.panelWidth = Math.max(0.74, preset.panelWidth - 0.024);
    preset.panelY = Math.min(0.38, preset.panelY + 0.012);
    preset.panelHeight = Math.max(0.34, preset.panelHeight - 0.02);
    preset.bodyY = Math.min(0.57, preset.bodyY + 0.012);
  } else if (layoutVariant === 2) {
    preset.panelX = Math.max(0.065, preset.panelX - 0.012);
    preset.panelWidth = Math.min(0.87, preset.panelWidth + 0.024);
    preset.panelY = Math.max(0.275, preset.panelY - 0.012);
    preset.panelHeight = Math.min(0.46, preset.panelHeight + 0.02);
    preset.bodyY = Math.max(0.49, preset.bodyY - 0.012);
  } else if (layoutVariant === 3) {
    preset.panelX = Math.min(0.14, preset.panelX + 0.02);
    preset.panelWidth = Math.max(0.72, preset.panelWidth - 0.04);
    preset.panelY = Math.min(0.40, preset.panelY + 0.02);
    preset.panelHeight = Math.max(0.33, preset.panelHeight - 0.035);
    preset.bodyY = Math.min(0.58, preset.bodyY + 0.018);
    preset.panelOpacity = Math.min(0.76, preset.panelOpacity + 0.025);
  }
  const palette = template.palette ?? "template";
  if (palette === "gold") {
    preset.accentHex = "EFD39A";
    preset.accentAss = "&H009AD3EF";
    preset.panelHex = "0A1411";
  } else if (palette === "emerald") {
    preset.accentHex = "B8E7C6";
    preset.accentAss = "&H00C6E7B8";
    preset.panelHex = "071A18";
  } else if (palette === "monochrome") {
    preset.accentHex = "E8E8E8";
    preset.accentAss = "&H00E8E8E8";
    preset.panelHex = "11151A";
  }

  const safeArea = template.safeArea ?? "standard";
  if (safeArea === "wide") {
    preset.panelX = Math.min(0.15, preset.panelX + 0.025);
    preset.panelWidth = Math.max(0.70, preset.panelWidth - 0.05);
    preset.panelY = Math.min(0.39, preset.panelY + 0.015);
    preset.panelHeight = Math.max(0.32, preset.panelHeight - 0.03);
  }

  const cameraPaths: VideoCameraPath[] = [
    "center",
    "left-to-right",
    "right-to-left",
    "top-to-bottom",
    "bottom-to-top",
  ];
  const cameraPath = cameraPaths[stableIndex(`${input.seed}:camera`, cameraPaths.length)];
  const fontPreset = template.fontPreset ?? "auto";
  const fontFamily = fontPreset === "naskh" || (fontPreset === "auto" && input.audience !== "kids")
    ? "Noto Naskh Arabic"
    : "Noto Sans Arabic";

  return {
    ...preset,
    width,
    height,
    isVertical,
    panelLeft: Math.round(width * preset.panelX),
    panelTop: Math.round(height * preset.panelY),
    panelPixelWidth: Math.round(width * preset.panelWidth),
    panelPixelHeight: Math.round(height * preset.panelHeight),
    bodyX: Math.round(width / 2),
    bodyAnchorY: Math.round(height * preset.bodyY),
    titleY: Math.round(height * 0.185),
    accentThickness: Math.max(5, Math.round(height * 0.004)),
    lineChars: Math.max(18, Math.floor((isVertical ? preset.lineCharsVertical : preset.lineCharsHorizontal) * (safeArea === "wide" ? 0.9 : 1))),
    linesPerPage: isVertical ? preset.linesPerPageVertical : preset.linesPerPageHorizontal,
    titleFontSize: isVertical ? preset.titleSizeVertical : preset.titleSizeHorizontal,
    bodyFontSize: isVertical ? preset.bodySizeVertical : preset.bodySizeHorizontal,
    cameraPath,
    zoomIncrement: 0.00012 + stableIndex(`${input.seed}:zoom`, 5) * 0.000022,
    fontFamily,
    captionStyle: template.captionStyle ?? (layoutVariant === 2 ? "minimal" : layoutVariant === 3 ? "boxed" : "classic"),
    sourceCardStyle: template.sourceCardStyle ?? (layoutVariant === 3 ? "compact" : "standard"),
  };
}

export type CaptionTiming = { start: number; end: number; text: string };

function captionWeight(page: string): number {
  const plain = page.replace(/\\N/g, " ").trim();
  const words = plain.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  const pauses = plain.match(/[،؛؟!.:]/gu)?.length ?? 0;
  return Math.max(1, words + pauses * 0.45);
}

/**
 * Estimates page-level caption cues from spoken text length and punctuation.
 * This is a duration-aware pacing fallback, not forced word-level alignment.
 */
/**
 * The band this composition draws its captions into, as fractions of the frame height.
 *
 * Captions are centred on `bodyAnchorY` (\an5) and take up to `linesPerPage` lines at
 * `bodyFontSize`, so the band is that block plus a small outline margin. The burned-in text
 * screen uses it to ignore our own caption layer on renders whose captions are intentional,
 * while every other pixel keeps being screened.
 */
export function resolveCaptionBandRatio(
  composition: Pick<VideoCompositionProfile, "bodyAnchorY" | "bodyFontSize" | "linesPerPage" | "height">,
): { topRatio: number; bottomRatio: number } {
  const height = Math.max(1, composition.height);
  const anchor = composition.bodyAnchorY / height;
  const lineHeight = composition.bodyFontSize * 1.35;
  const blockRatio = (composition.linesPerPage * lineHeight) / height;
  const padding = 0.015;
  const half = blockRatio / 2 + padding;
  const topRatio = Math.max(0, anchor - half);
  const bottomRatio = Math.min(1, anchor + half);
  return { topRatio, bottomRatio };
}

export function planCaptionTimings(
  pages: string[],
  audioDuration: number,
  options: { leadInSeconds?: number; tailSeconds?: number; minimumPageSeconds?: number } = {},
): CaptionTiming[] {
  if (!pages.length) return [];
  const safeDuration = Number.isFinite(audioDuration) ? Math.max(0, audioDuration) : 0;
  const leadIn = Math.min(Math.max(0, options.leadInSeconds ?? 0.25), safeDuration * 0.08);
  const tail = Math.min(Math.max(0, options.tailSeconds ?? 0.4), safeDuration * 0.12);
  const start = Math.min(leadIn, safeDuration * 0.1);
  const end = Math.max(start + 0.05, safeDuration - tail);
  const available = Math.max(0.05, end - start);
  const minimumPageSeconds = Math.max(0, options.minimumPageSeconds ?? 1.35);
  const weights = pages.map(captionWeight);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const useMinimum = available >= minimumPageSeconds * pages.length;
  const distributable = useMinimum ? available - minimumPageSeconds * pages.length : available;
  let cursor = start;
  return pages.map((page, index) => {
    const base = useMinimum ? minimumPageSeconds : 0;
    const share = distributable * (weights[index] / totalWeight);
    const pageStart = cursor;
    const pageEnd = index === pages.length - 1 ? end : Math.min(end, cursor + base + share);
    cursor = pageEnd;
    return { start: pageStart, end: pageEnd, text: page };
  });
}

/**
 * Wraps and paginates the full approved narration without dropping trailing lines.
 * ASS line-break markers are emitted only after the original words are retained.
 */
export function paginateCaptionText(value: string, lineChars: number, linesPerPage: number): string[] {
  const maxChars = Math.max(12, Math.floor(lineChars));
  const pageLines = Math.max(1, Math.floor(linesPerPage));
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? line + " " + word : word;
    if (candidate.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  const pages: string[] = [];
  for (let index = 0; index < lines.length; index += pageLines) {
    pages.push(lines.slice(index, index + pageLines).join("\\N"));
  }
  return pages.length ? pages : [value.trim()];
}
