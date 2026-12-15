import { countTextComponents, scorePosterGlyphs, type PosterGlyphReport, type PosterFrame } from "./poster-glyph-gate";

/**
 * Does this render actually put Arabic glyphs on the frame?
 *
 * Everything else in the font chain checks a shape: the family is one of the
 * three we vendor, the file is on disk, the filter has a fontsdir. All of that
 * was true and three videos still shipped with notdef boxes, because the only
 * thing that proves a glyph reached the frame is reading the frame.
 *
 * So this renders one frame with the composition's own style block and the same
 * ffmpeg, fontsdir and libass as the real encode, then scores it with the poster
 * glyph gate. A frame of boxes fails the render before the encode starts.
 */

export const PROBE_ARABIC_TEXT = "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ";
export const PROBE_LATIN_TEXT = "ZIKR 108:1";

/**
 * The style the probe draws with: the one the verse actually uses.
 *
 * This used to take the first `Style:` line in the file, which is the Badge — a 24px corner
 * label. On 2026-12-13 that probe passed on a master whose captions and end card were entirely
 * notdef boxes, because a single 24px line in a 1080x1920 frame is too little ink for the box
 * scorer to judge. The probe has to draw in the style a reader reads, at that style's size, or
 * it is testing the corner label.
 */
export function captionStyleOf(assSource: string): string {
  const eventsAt = assSource.indexOf("[Events]");
  const head = eventsAt < 0 ? assSource : assSource.slice(0, eventsAt);
  const declared = [...head.matchAll(/^Style:\s*([^,]+),/gm)].map((m) => m[1].trim());
  if (declared.length === 0) throw new Error("caption probe: the generated ASS declares no styles");
  if (eventsAt >= 0) {
    for (const line of assSource.slice(eventsAt).split("\n")) {
      if (!line.startsWith("Dialogue:")) continue;
      const style = (line.slice("Dialogue:".length).split(",")[3] ?? "").trim();
      if (/verse|caption/i.test(style) && declared.includes(style)) return style;
    }
  }
  return declared[0];
}

/** Take the real ASS header and styles, drop its dialogues, add a probe line. */
export function buildProbeAss(
  assSource: string,
  text: string = PROBE_ARABIC_TEXT,
  override: string = "",
): { ass: string; style: string } {
  const eventsAt = assSource.indexOf("[Events]");
  if (eventsAt < 0) throw new Error("caption probe: the generated ASS has no [Events] section");
  const head = assSource.slice(0, eventsAt);
  const style = captionStyleOf(assSource);
  const events =
    "[Events]\n" +
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n" +
    // The override block carries the position. Dropping it put the probe line wherever the style's
    // alignment and margins fell, which is a different frame from the one the reference was read
    // from - and it is why the mark probe refused a correct render twice.
    "Dialogue: 0,0:00:00.00,0:00:10.00," + style + ",,0,0,0,," + override + text + "\n";
  return { ass: head + events, style };
}

/**
 * A canonical ASS for the mark probe: one verse, the face under test, nothing else.
 *
 * The mark check compares a rendered verse against a reference frame, so the frame it renders has to
 * be the frame the reference was read from: the same style block, the same size, the same position.
 * Using the request's own composition instead made the comparison depend on that request's caption
 * style - a boxed caption merges its background with the letter bodies and moves the band the marks
 * are measured against - and the first real render after the shaping fix failed a correct frame for
 * exactly that reason. What varies here is the face, which is what the check is about.
 */
/** Where the canonical mark frame puts its line. The fixtures were drawn here; so is the probe. */
export function canonicalMarkProbePosition(width: number, height: number): string {
  return "{\\fad(0,0)\\an5\\pos(" + Math.round(width / 2) + "," + Math.round(height * 0.515) + ")}";
}

export function buildCanonicalMarkProbeAss(options: {
  family: string;
  size: number;
  text: string;
  width: number;
  height: number;
  /** The Verse style's bold flag. The reference frames were drawn at the face's own weight. */
  bold?: 0 | 1;
}): string {
  const { family, size, text, width, height, bold = 0 } = options;
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: " + width,
    "PlayResY: " + height,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Verse," + family + "," + size + ",&H00FFFFFF,&H00000000,&H00101513,&H9A07110E," + bold + ",0,0,0,100,100,0,0,1,3,2,5,100,100,190,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 1,0:00:00.00,0:00:10.00,Verse,,0,0,0,," + canonicalMarkProbePosition(width, height) + text,
    "",
  ].join("\n");
}

export type ProbeRun = (args: {
  assPath: string;
  fontDir: string;
  width: number;
  height: number;
}) => Promise<Uint8Array>;

export type ProbeResult = {
  report: PosterGlyphReport;
  latinInk: number;
  style: string;
  /** The frame itself, one byte per pixel: the mark check reads its glyph positions. */
  gray: Uint8Array;
};

/**
 * Render one probe frame and score it. `run` is injected so the contract can be
 * tested without ffmpeg; the render path passes the real one.
 */
export async function probeCaptionRendering(options: {
  assSource: string;
  fontDir: string;
  width: number;
  height: number;
  run: ProbeRun;
  writeProbe: (ass: string) => string;
  text?: string;
  /** An ASS override block to keep in front of the probe line, such as the reference position. */
  override?: string;
}): Promise<ProbeResult> {
  const { ass, style } = buildProbeAss(options.assSource, options.text ?? PROBE_ARABIC_TEXT, options.override ?? "");
  const assPath = options.writeProbe(ass);
  const gray = await options.run({ assPath, fontDir: options.fontDir, width: options.width, height: options.height });
  const expected = options.width * options.height;
  if (gray.length < expected) {
    throw new Error("caption probe: ffmpeg returned " + gray.length + " bytes, expected " + expected);
  }
  const report = scorePosterGlyphs({ width: options.width, height: options.height, gray: gray.subarray(0, expected) });
  let latinInk = 0;
  for (let i = 0; i < expected; i += 1) if (gray[i] > 200) latinInk += 1;
  return { report, latinInk, style, gray: gray.subarray(0, expected) };
}

export function assertCaptionRendersArabic(result: ProbeResult, fontDir: string): void {
  if (result.report.tofu) {
    throw new Error(
      "caption probe: style \"" + result.style + "\" rendered boxes instead of Arabic with fontsdir " +
        fontDir + " (" + result.report.boxRow + " identical boxes on one line, " +
        result.report.lineShare + " of it). The family named in the style does not resolve to a " +
        "font with Arabic glyphs in this environment, so this render would ship unreadable text.",
    );
  }
  if (result.latinInk === 0) {
    throw new Error(
      "caption probe: nothing was drawn at all with style \"" + result.style + "\" and fontsdir " +
        fontDir + ", so the probe proves nothing about the Arabic. Check the filter before trusting it.",
    );
  }
}

/** Start of the end card in a generated ASS, in seconds, or null if it has none. */
export function endCardTime(assSource: string): number | null {
  const eventsAt = assSource.indexOf("[Events]");
  if (eventsAt < 0) return null;
  let latest: number | null = null;
  for (const line of assSource.slice(eventsAt).split("\n")) {
    if (!line.startsWith("Dialogue:")) continue;
    const fields = line.slice("Dialogue:".length).split(",");
    if (fields.length < 10) continue;
    const style = (fields[3] ?? "").trim().toLowerCase();
    if (style !== "endcard") continue;
    const stamp = (fields[1] ?? "").trim();
    const m = stamp.match(/^(\d+):(\d{2}):(\d{2})(?:\.(\d+))?$/);
    if (!m) continue;
    const seconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + (m[4] ? Number("0." + m[4]) : 0);
    if (latest === null || seconds > latest) latest = seconds;
  }
  return latest;
}

/**
 * The end card is where this went wrong: the poster is frame 0, so a gate that
 * scores the poster was green while the last card of the master was boxes. This
 * takes the frame the end card actually occupies and requires both that it is not
 * boxes and that it carries text at all.
 */
export function assertEndCardHasText(frame: PosterFrame, atSeconds: number): { report: PosterGlyphReport; textComponents: number } {
  const report = scorePosterGlyphs(frame);
  const textComponents = countTextComponents(frame);
  if (report.tofu) {
    throw new Error(
      "end card at " + atSeconds.toFixed(1) + "s rendered boxes instead of Arabic (" + report.boxRow +
        " identical boxes on one line, " + report.lineShare + " of it); refusing to publish an unreadable master.",
    );
  }
  if (textComponents < 15) {
    throw new Error(
      "end card at " + atSeconds.toFixed(1) + "s carries no text (" + textComponents +
        " glyph-sized marks); the master would publish with an empty end card.",
    );
  }
  return { report, textComponents };
}
