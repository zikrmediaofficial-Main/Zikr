/**
 * How much ink the end card's credits actually put on the frame.
 *
 * The credits are licence terms - the Quran Foundation sentence and Tanzil's line - and on 2026-12-20 a
 * published master carried both of them at 10 px of ink on a 1920-tall frame: 0.52% of the height,
 * 0.76 mm of letter on a 6.1" phone. Contrast passed, the text was present, and nobody could read it.
 * Every check that asked "is the credit there" said yes, which is why the check has to ask how tall it is.
 *
 * The floor is 1.25% of the frame height: 24 px at 1080x1920 and 14 px at 1920x1080. Under libass ink is
 * 0.44 of the ASS font size, so the styles are 54 and 32. The measurement is taken from the rendered
 * frame rather than from the style block, because the style block is what was wrong.
 */

/** The floor: 1.25% of the frame height, measured as ink on the rendered frame. */
export const END_CARD_MIN_INK_FRACTION = 0.0125;

/**
 * Which credit rule a render was made under.
 *
 * The publish gate enforces the floor on this version and above, and exempts and counts anything below
 * it. An integer rather than a timestamp, because a clock cannot say whether a renderer had the rule and
 * a version can: every master rendered before the rule existed carries nothing, and every one after it
 * carries 1 or more.
 */
export const CREDIT_RULE_VERSION = 1;

/** A pixel this much brighter than the film's dark tone is lettering rather than picture. */
const INK_THRESHOLD = 90;

/** How far above its anchor a line's ink can reach, and how far below it can descend. */
const SEARCH_ABOVE = 0.035;
const SEARCH_BELOW = 0.012;

/**
 * The y anchors of the credit lines, read from the ASS the render actually used.
 *
 * The two lines are the only dialogues in the EndCard style, so the file itself says where to look - a
 * gate that assumed the bottom of the frame would measure the platform's caption bar on a feed film,
 * where the block moves up into the safe band.
 */
export function endCardCreditAnchors(assSource: string): number[] {
  const anchors: number[] = [];
  for (const line of assSource.split("\n")) {
    if (!line.startsWith("Dialogue:")) continue;
    const fields = line.slice("Dialogue:".length).split(",");
    if ((fields[3] ?? "").trim() !== "EndCard") continue;
    const text = fields.slice(9).join(",");
    const positioned = text.match(/\\pos\(\s*-?\d+(?:\.\d+)?\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/);
    if (!positioned) continue;
    const y = Number(positioned[1]);
    if (Number.isFinite(y)) anchors.push(y);
  }
  return anchors;
}

/**
 * The tallest run of ink rows around each anchor, in pixels.
 *
 * A run is contiguous rows carrying at least one pixel above the ink threshold, which is what a line of
 * lettering looks like from the outside: the outline is ink too, so this measures what a viewer sees
 * rather than the font size somebody asked for.
 */
export function measureCreditInkHeights(input: {
  gray: Uint8Array | ArrayLike<number>;
  width: number;
  height: number;
  anchors: readonly number[];
  inkThreshold?: number;
}): number[] {
  const { gray, width, height, anchors } = input;
  const threshold = input.inkThreshold ?? INK_THRESHOLD;
  return anchors.map((anchor) => {
    const from = Math.max(0, Math.round(anchor - height * SEARCH_ABOVE));
    const to = Math.min(height - 1, Math.round(anchor + height * SEARCH_BELOW));
    // The run the anchor sits in, not the tallest run in the window. An anchor is the bottom of its own
    // line, so a taller neighbour above it - the call to action, or the previous credit line - is a
    // different line and counting it would measure the wrong ink. This read 68 px on a real render whose
    // credit line was 29 px, because the window reached the line above it.
    const runs: Array<{ start: number; end: number }> = [];
    let start: number | null = null;
    for (let y = from; y <= to; y += 1) {
      let lit = false;
      const rowStart = y * width;
      for (let x = 0; x < width; x += 1) {
        if (Number(gray[rowStart + x]) > threshold) {
          lit = true;
          break;
        }
      }
      if (lit && start === null) start = y;
      if (!lit && start !== null) {
        runs.push({ start, end: y - 1 });
        start = null;
      }
    }
    if (start !== null) runs.push({ start, end: to });
    if (runs.length === 0) return 0;
    const own = runs.find((run) => anchor >= run.start && anchor <= run.end)
      ?? runs.filter((run) => run.end <= anchor + 1).at(-1)
      ?? runs[0];
    return own.end - own.start + 1;
  });
}

/**
 * Refuse a render whose credits are present and unreadable.
 *
 * The message names the measured height, the floor and the frame, because the next person's question is
 * "how small was it" rather than "did the gate fail".
 */
export function assertCreditInkHeights(input: {
  gray: Uint8Array | ArrayLike<number>;
  width: number;
  height: number;
  anchors: readonly number[];
  atSeconds: number;
}): { inkHeights: number[]; floorPx: number } {
  const floorPx = Math.round(input.height * END_CARD_MIN_INK_FRACTION);
  const inkHeights = measureCreditInkHeights(input);
  const small = inkHeights.filter((height) => height < floorPx);
  if (small.length > 0) {
    throw new Error(
      "end card at " + input.atSeconds.toFixed(1) + "s carries a credit " + small.join("/") +
        " px tall on a " + input.width + "x" + input.height + " frame; the floor is " + floorPx +
        " px (" + (END_CARD_MIN_INK_FRACTION * 100).toFixed(2) + "% of the height). " +
        "A credit nobody can read is not a credit.",
    );
  }
  return { inkHeights, floorPx };
}

/**
 * The credit facts the publish gate reads, copied from the render onto the queue row.
 *
 * The render measured the ink; the gate reads the queue row. Copying the numbers here means the gate
 * answers its question without downloading a frame or trusting a clock, and a master rendered before the
 * rule carries nulls rather than a version it never had.
 */
export function creditFactsForQueue(content: unknown): Record<string, unknown> | null {
  const record = content && typeof content === "object" && !Array.isArray(content)
    ? (content as Record<string, unknown>)
    : null;
  const render = record?.render && typeof record.render === "object" && !Array.isArray(record.render)
    ? (record.render as Record<string, unknown>)
    : null;
  if (!render) return null;
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  return {
    creditRuleVersion: number(render.creditRuleVersion),
    creditInkPx: number(render.creditInkPx),
    creditLineCount: number(render.creditLineCount),
    creditFloorPx: number(render.creditFloorPx),
    generatedAt: typeof render.generatedAt === "string" ? render.generatedAt : null,
  };
}
