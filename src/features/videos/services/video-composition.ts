import { normalise } from "@/features/quran/utils/quran-tokenise.mjs";
import { groupProtectedPhrases } from "./caption-phrases";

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
  /**
   * A category's own caption size as a fraction of the frame height, when the look's default is too
   * small for the content. Quran only today; everything else falls back to the look. It belongs on
   * the preset because the preset is what carries it to the renderer.
   */
  captionHeightFraction?: number;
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
  /**
   * A category's own caption size, as a fraction of the frame height, when the full-frame look's
   * default is too small for the content. Quran only today; everything else falls back to the look.
   */
  captionHeightFraction?: number;
  cameraPath: VideoCameraPath;
  zoomIncrement: number;
  fontFamily: "Noto Naskh Arabic" | "Noto Sans Arabic" | "Amiri";
  /**
   * The Verse style's bold flag. The Quran caption face is Noto Naskh Bold: the channel's
   * published frames are that weight, and the weight is part of what the verse looks like.
   */
  captionBold: 0 | 1;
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
    // 34 characters a line, not 26. The wrap is a character count and the pages are planned from it,
    // so this is the value that decides how many pages a chapter takes - the font size does not touch
    // pagination at all. At 34 Al-Jumu'ah is 13 pages with one ayah across a page boundary; at 26 it
    // was 22 pages with five. 34 characters at this size is about 388 px of a 1080-wide frame.
    lineCharsVertical: 34, lineCharsHorizontal: 48,
    linesPerPageVertical: 3, linesPerPageHorizontal: 2,
    titleSizeVertical: 48, titleSizeHorizontal: 39,
    bodySizeVertical: 64, bodySizeHorizontal: 50,
    // The verse is drawn at 2.8125% of the frame height - 54 px on a 1920-tall frame - rather than the
    // full-frame look's 1.8%. Measured on a rendered frame: 35 px put a line at 1.9% of the height,
    // which is about half what a phone wants, and 54 px puts it at 2.9%, inside the three-to-four
    // percent band. Quran only: the other categories keep the look's own fraction.
    captionHeightFraction: 0.028125,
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

/**
 * ضبط الشكل — the look knobs an operator may set per video or as a default.
 *
 * The renderer already drew every video from a preset per category; this is the
 * same set of numbers, made settable. The clamps below are not preferences: the
 * QA gates read the same numbers, so a value outside them produces a frame that
 * the contrast sweep, the near-black check or the caption-band check rejects
 * after the render has already been paid for.
 */
export type VideoCompositionTuning = {
  accentHex?: string;
  panelHex?: string;
  panelOpacity?: number;
  panelWidth?: number;
  panelHeight?: number;
  panelY?: number;
  bodyY?: number;
  lineChars?: number;
  linesPerPage?: number;
  titleSize?: number;
  bodySize?: number;
  contrast?: number;
  saturation?: number;
  cameraPath?: VideoCameraPath | "auto";
  zoom?: "auto" | "off" | "slow" | "fast";
};

export type VideoCompositionOverrides = {
  /** Applied to every category before the per-category block. */
  base?: VideoCompositionTuning;
  /** One block per composition key; anything absent keeps the preset. */
  categories?: Partial<Record<VideoCompositionKey, VideoCompositionTuning>>;
};

type Clamp = { min: number; max: number; step: number; reason: string };

export const VIDEO_COMPOSITION_CLAMPS: Record<
  | "panelOpacity"
  | "panelWidth"
  | "panelHeight"
  | "panelY"
  | "bodyY"
  | "lineChars"
  | "linesPerPage"
  | "titleSize"
  | "bodySize"
  | "contrast"
  | "saturation",
  Clamp
> = {
  panelOpacity: {
    min: 0.35,
    max: 0.9,
    step: 0.01,
    reason: "أقل من 0.35 تذوب اللوحة في الخلفية فيسقط فحص التباين على النص.",
  },
  panelWidth: {
    min: 0.62,
    max: 0.94,
    step: 0.01,
    reason: "أضيق من 0.62 يقطع الآية في أكثر من سطرين، وأعرض من 0.94 يخرج عن المنطقة الآمنة للريلز.",
  },
  panelHeight: {
    min: 0.26,
    max: 0.58,
    step: 0.01,
    reason: "خارج هذا المدى يغطي النص واجهة الفيديو أو يترك مساحة فارغة تُحسب إطارًا معيبًا.",
  },
  panelY: {
    min: 0.2,
    max: 0.44,
    step: 0.01,
    reason: "أعلى من 0.2 يصطدم بالعنوان، وأسفل من 0.44 يخرج النص من منتصف الشاشة.",
  },
  bodyY: {
    min: 0.42,
    max: 0.62,
    step: 0.01,
    reason: "يحدد نطاق الترجمة الذي يتجاهله فحص النص المحروق؛ خروجه عنه يعيد الفحص على نصنا نفسه.",
  },
  lineChars: {
    min: 18,
    max: 70,
    step: 1,
    reason: "أقل من 18 يقطع الكلمة، وأكثر من 70 يصغّر الخط تحت حد القراءة على الهاتف. المقاس الأفقي يحتمل أعلاها.",
  },
  linesPerPage: {
    min: 1,
    max: 4,
    step: 1,
    reason: "أربعة أسطر هي أقصى ما يبقى مقروءًا داخل اللوحة قبل أن تتجاوزها.",
  },
  titleSize: {
    min: 30,
    max: 64,
    step: 1,
    reason: "خارج المدى يزاحم العنوان النص أو يصبح غير مقروء في الصورة المصغرة.",
  },
  bodySize: {
    min: 38,
    max: 82,
    step: 1,
    reason: "أصغر من 38 يفشل في القراءة على الهاتف، وأكبر من 82 يدفع النص خارج اللوحة.",
  },
  contrast: {
    min: 1,
    max: 1.25,
    step: 0.01,
    reason: "فوق 1.25 يبيّض الخلفية ويطمس تفاصيل المشهد، وتحته يفقد النص حدّه.",
  },
  saturation: {
    min: 0.85,
    max: 1.2,
    step: 0.01,
    reason: "خارج المدى يخرج اللون عن هوية القالب.",
  },
};

/** The look knobs the renderer derives itself, so the panel can say why they are absent. */
export const VIDEO_COMPOSITION_FIXED = [
  {
    field: "captionBand",
    label: "نطاق الترجمة",
    reason: "يُحسب من موضع النص وحجمه، لأن فحص النص المحروق يتجاهل هذا النطاق تحديدًا.",
  },
  {
    field: "accentThickness",
    label: "سماكة الشريط",
    reason: "تُحسب من ارتفاع الفيديو لتبقى متناسبة على المقاسين.",
  },
  {
    field: "fontFamily",
    label: "نوع الخط",
    reason: "يُضبط من إعداد القالب (نسخ أو سانس)، لا لكل فيديو، لأن الخط المحمّل في الرندر واحد.",
  },
] as const;

function clampNumber(value: unknown, clamp: Clamp): number | undefined {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(clamp.max, Math.max(clamp.min, n));
}

function parseHex(value: unknown): string | undefined {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim())
    ? value.trim().toUpperCase()
    : undefined;
}

/** ASS colour is &HAABBGGRR; the panel speaks #RRGGBB. */
export function hexToAss(hex: string): string {
  const clean = parseHex(hex) ?? "#FFFFFF";
  return `&H00${clean.slice(5, 7)}${clean.slice(3, 5)}${clean.slice(1, 3)}`;
}

export function parseVideoCompositionTuning(value: unknown): VideoCompositionTuning | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const tuning: VideoCompositionTuning = {};
  const accent = parseHex(row.accentHex);
  if (accent) tuning.accentHex = accent;
  const panel = parseHex(row.panelHex);
  if (panel) tuning.panelHex = panel;
  for (const key of [
    "panelOpacity",
    "panelWidth",
    "panelHeight",
    "panelY",
    "bodyY",
    "lineChars",
    "linesPerPage",
    "titleSize",
    "bodySize",
    "contrast",
    "saturation",
  ] as const) {
    const clamped = clampNumber(row[key], VIDEO_COMPOSITION_CLAMPS[key]);
    if (clamped !== undefined) tuning[key] = clamped;
  }
  const camera = row.cameraPath;
  if (
    camera === "auto" ||
    camera === "center" ||
    camera === "left-to-right" ||
    camera === "right-to-left" ||
    camera === "top-to-bottom" ||
    camera === "bottom-to-top"
  ) {
    tuning.cameraPath = camera;
  }
  if (row.zoom === "auto" || row.zoom === "off" || row.zoom === "slow" || row.zoom === "fast") {
    tuning.zoom = row.zoom;
  }
  return Object.keys(tuning).length ? tuning : null;
}

export function parseVideoCompositionOverrides(value: unknown): VideoCompositionOverrides | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const overrides: VideoCompositionOverrides = {};
  const base = parseVideoCompositionTuning(row.base);
  if (base) overrides.base = base;
  if (row.categories && typeof row.categories === "object" && !Array.isArray(row.categories)) {
    const categories: Partial<Record<VideoCompositionKey, VideoCompositionTuning>> = {};
    for (const key of ["quran", "hadith", "dua", "adhkar", "story", "kids", "editorial"] as const) {
      const parsed = parseVideoCompositionTuning((row.categories as Record<string, unknown>)[key]);
      if (parsed) categories[key] = parsed;
    }
    if (Object.keys(categories).length) overrides.categories = categories;
  }
  return overrides.base || overrides.categories ? overrides : null;
}

function stableIndex(seed: string, length: number): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % Math.max(1, length);
}

/** The preset key a category and audience resolve to, exported so a form can address it. */
export function videoCompositionKey(category: string, audience: unknown): VideoCompositionKey {
  return compositionKey(category, audience);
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
    fontPreset?: "auto" | "naskh" | "sans" | "uthmani";
    palette?: "template" | "gold" | "emerald" | "monochrome";
    safeArea?: "standard" | "wide";
    captionStyle?: "classic" | "minimal" | "boxed";
    sourceCardStyle?: "standard" | "compact";
    composition?: VideoCompositionOverrides;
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

  // The operator's tuning lands after the preset, the seeded layout variant and
  // the palette, so a number he sets is the number the render draws.
  const categoryKey = compositionKey(input.category, input.audience);
  const tuning: VideoCompositionTuning = {
    ...(template.composition?.base ?? {}),
    ...(template.composition?.categories?.[categoryKey] ?? {}),
  };
  if (tuning.accentHex) {
    preset.accentHex = tuning.accentHex;
    preset.accentAss = hexToAss(tuning.accentHex);
  }
  if (tuning.panelHex) preset.panelHex = tuning.panelHex;
  if (tuning.panelOpacity !== undefined) preset.panelOpacity = tuning.panelOpacity;
  if (tuning.panelWidth !== undefined) preset.panelWidth = tuning.panelWidth;
  if (tuning.panelHeight !== undefined) preset.panelHeight = tuning.panelHeight;
  if (tuning.panelY !== undefined) preset.panelY = tuning.panelY;
  if (tuning.bodyY !== undefined) preset.bodyY = tuning.bodyY;
  if (tuning.linesPerPage !== undefined) {
    preset.linesPerPageVertical = tuning.linesPerPage;
    preset.linesPerPageHorizontal = tuning.linesPerPage;
  }
  if (tuning.titleSize !== undefined) {
    if (isVertical) preset.titleSizeVertical = tuning.titleSize;
    else preset.titleSizeHorizontal = tuning.titleSize;
  }
  if (tuning.bodySize !== undefined) {
    if (isVertical) preset.bodySizeVertical = tuning.bodySize;
    else preset.bodySizeHorizontal = tuning.bodySize;
  }
  if (tuning.lineChars !== undefined) {
    if (isVertical) preset.lineCharsVertical = tuning.lineChars;
    else preset.lineCharsHorizontal = tuning.lineChars;
  }
  if (tuning.contrast !== undefined) preset.contrast = tuning.contrast;
  if (tuning.saturation !== undefined) preset.saturation = tuning.saturation;

  const cameraPaths: VideoCameraPath[] = [
    "center",
    "left-to-right",
    "right-to-left",
    "top-to-bottom",
    "bottom-to-top",
  ];
  const cameraPath =
    tuning.cameraPath && tuning.cameraPath !== "auto"
      ? tuning.cameraPath
      : cameraPaths[stableIndex(`${input.seed}:camera`, cameraPaths.length)];
  const zoomIncrement =
    tuning.zoom === "off"
      ? 0.00004
      : tuning.zoom === "slow"
        ? 0.00012
        : tuning.zoom === "fast"
          ? 0.00024
          : 0.00012 + stableIndex(`${input.seed}:zoom`, 5) * 0.000022;
  const fontPreset = template.fontPreset ?? "auto";
  // Quran captions carry Uthmani orthography: alef wasla, small high marks, waqf
  // signs, and a diacritic on most letters.
  //
  // The face was blamed twice for a shaping defect. On 2026-12-14 a verse published with
  // every diacritic detached, and the Quran path was moved from Noto Naskh Arabic to Amiri
  // on the theory that Naskh's mark design was the cause. It was not. libass was drawing
  // the run with SIMPLE shaping, which never asks HarfBuzz where a mark belongs; the same
  // Naskh Bold face, drawn through `ass=` with `shaping=complex`, seats every mark on its
  // letter (frames in scripts/tests/fixtures/caption-marks). So the Quran path keeps the
  // face and the weight the channel's published videos already have - Noto Naskh Bold at
  // the preset's size - and the fix stays where it belongs, in the shaping mode.
  //
  // The face is still not chosen by a comment: the render probe measures the marks'
  // positions against verified frames of this exact face and weight before the encode
  // starts (caption-mark-attachment.ts), and the poster probe still refuses notdef boxes.
  // An explicit sans request still wins, and kids keep sans.
  const quranFace =
    fontPreset === "uthmani" || (fontPreset === "auto" && preset.key === "quran" && input.audience !== "kids");
  const fontFamily =
    fontPreset === "sans" || (fontPreset === "auto" && input.audience === "kids")
      ? "Noto Sans Arabic"
      : "Noto Naskh Arabic";
  const captionBold: 0 | 1 = quranFace && fontFamily === "Noto Naskh Arabic" ? 1 : 0;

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
    ...(preset.captionHeightFraction != null ? { captionHeightFraction: preset.captionHeightFraction } : {}),
    cameraPath,
    zoomIncrement,
    fontFamily,
    captionBold,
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

/**
 * The widest share of the frame the burned-in text screen may ever be told to ignore.
 *
 * The exclusion exists so our own card is not mistaken for someone else's burned-in caption. It must
 * never become a way to switch the screen off: a composition that asks for a band covering most of
 * the picture gets half of it, centred where it asked, and the rest of the frame keeps being
 * screened. Measured 2026-12-17: our own dhikr card sits well inside half the frame, so the clamp
 * costs the legitimate case nothing.
 */
export const MAX_EXCLUDED_BAND_SPAN = 0.5;

/** Keep an excluded band inside the frame and inside MAX_EXCLUDED_BAND_SPAN. */
export function clampCaptionBand(band: { topRatio: number; bottomRatio: number }): { topRatio: number; bottomRatio: number } {
  const top = Math.min(1, Math.max(0, Number.isFinite(band.topRatio) ? band.topRatio : 0));
  const bottom = Math.min(1, Math.max(0, Number.isFinite(band.bottomRatio) ? band.bottomRatio : 0));
  if (bottom <= top) return { topRatio: top, bottomRatio: top };
  if (bottom - top <= MAX_EXCLUDED_BAND_SPAN) return { topRatio: top, bottomRatio: bottom };
  const centre = (top + bottom) / 2;
  const half = MAX_EXCLUDED_BAND_SPAN / 2;
  return {
    topRatio: Math.max(0, Math.min(1 - MAX_EXCLUDED_BAND_SPAN, centre - half)),
    bottomRatio: Math.min(1, Math.max(MAX_EXCLUDED_BAND_SPAN, centre + half)),
  };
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
/** Where an Arabic card line may end a phrase: the marks the captions already use. */
const CAPTION_BREAK_MARKS = /[،.:؛؟!]/;

function endsAtBreakMark(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.length > 0 && CAPTION_BREAK_MARKS.test(trimmed.slice(-1));
}

/** Index just past the last break mark in the line, or -1 when there is none. */
function lastBreakMarkCut(line: string): number {
  for (let index = line.length - 1; index >= 0; index -= 1) {
    if (CAPTION_BREAK_MARKS.test(line[index])) return index + 1;
  }
  return -1;
}

export function paginateCaptionText(value: string, lineChars: number, linesPerPage: number): string[] {
  const maxChars = Math.max(12, Math.floor(lineChars));
  const pageLines = Math.max(1, Math.floor(linesPerPage));
  const raw = value.trim().split(/\s+/).filter(Boolean);
  if (!raw.length) return [""];
  // A token that is nothing but Quranic marks is not a word, and it may not stand on its own:
  // as its own unit it could start a line or a page with a bare pause mark. It is attached to
  // the word before it, and its characters are kept, because they are part of the text being
  // rendered. The rule for what counts as a mark is the shared one in quran-tokenise.mjs.
  const words: string[] = [];
  for (const token of raw) {
    if (words.length > 0 && normalise(token) === "") {
      words[words.length - 1] = words[words.length - 1] + " " + token;
    } else {
      words.push(token);
    }
  }
  // A protected phrase is one unit here, so a line never ends inside one. The words and their order are
  // untouched; only the places a break may fall change.
  const units = groupProtectedPhrases(words);
  const lines: string[] = [];
  let line = "";
  for (const word of units) {
    const candidate = line ? line + " " + word : word;
    if (candidate.length > maxChars && line) {
      // End the line at a phrase boundary when one fits, so a caption does not strand half a
      // phrase ("لَهُ الْمُلْكُ وَلَهُ" | "الْحَمْدُ..."). Falls back to the word boundary, which is
      // the only option when the line carries no break mark. A single word longer than the
      // budget is still emitted whole: text is never dropped and the loop always advances.
      const cut = lastBreakMarkCut(line);
      if (cut > 0 && cut < line.length) {
        lines.push(line.slice(0, cut).trim());
        line = (line.slice(cut).trim() + " " + word).trim();
      } else {
        lines.push(line);
        line = word;
      }
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  const pages: string[] = [];
  let index = 0;
  while (index < lines.length) {
    let end = Math.min(lines.length, index + pageLines);
    if (end < lines.length) {
      // A page boundary that falls mid-phrase reads as carelessness on a card. Prefer the last
      // line inside this page that ends on a break mark; keep at least one line on the page, and
      // keep the word boundary when nothing inside the page ends on one.
      for (let probe = end - 1; probe > index; probe -= 1) {
        if (endsAtBreakMark(lines[probe])) {
          end = probe + 1;
          break;
        }
      }
    }
    pages.push(lines.slice(index, end).join("\\N"));
    index = end;
  }
  return pages.length ? pages : [value.trim()];
}
