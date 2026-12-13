import { scorePosterGlyphs, type PosterGlyphReport } from "./poster-glyph-gate";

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

/** Take the real ASS header and styles, drop its dialogues, add a probe line. */
export function buildProbeAss(assSource: string, text: string = PROBE_ARABIC_TEXT): { ass: string; style: string } {
  const eventsAt = assSource.indexOf("[Events]");
  if (eventsAt < 0) throw new Error("caption probe: the generated ASS has no [Events] section");
  const head = assSource.slice(0, eventsAt);
  const styleMatch = head.match(/^Style:\s*([^,]+),/m);
  if (!styleMatch) throw new Error("caption probe: the generated ASS declares no styles");
  const style = styleMatch[1].trim();
  const events =
    "[Events]\n" +
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n" +
    "Dialogue: 0,0:00:00.00,0:00:10.00," + style + ",,0,0,0,," + text + "\n";
  return { ass: head + events, style };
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
}): Promise<ProbeResult> {
  const { ass, style } = buildProbeAss(options.assSource, options.text ?? PROBE_ARABIC_TEXT);
  const assPath = options.writeProbe(ass);
  const gray = await options.run({ assPath, fontDir: options.fontDir, width: options.width, height: options.height });
  const expected = options.width * options.height;
  if (gray.length < expected) {
    throw new Error("caption probe: ffmpeg returned " + gray.length + " bytes, expected " + expected);
  }
  const report = scorePosterGlyphs({ width: options.width, height: options.height, gray: gray.subarray(0, expected) });
  let latinInk = 0;
  for (let i = 0; i < expected; i += 1) if (gray[i] > 200) latinInk += 1;
  return { report, latinInk, style };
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
