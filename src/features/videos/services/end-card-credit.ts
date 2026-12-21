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

/**
 * How long the end card lasts, and therefore which frame the verse stops on.
 *
 * The card is the film's last seconds: the licence lines, and a moment that is not the verse's. The verse
 * holds until the card begins - see lastVerseFrameSeconds for why that is not the same as the film's end.
 */
export const END_CARD_SECONDS = 3;

/**
 * The last frame a verse belongs on: the frame the end card begins, or the film's end when there is no card.
 *
 * This replaced "hold the last page until the video ends", which was right when no film had a card: on the
 * 2026-12-13 master the verse vanished at 24.5s against a 25.71s runtime and the film finished on an empty
 * panel. Every quran film now ends on a three-second card, and holding the page to the film's length dragged
 * the closing ayah across it and onto the licence lines - on the 2026-12-21 master the recitation's last word
 * lands at 41.4s and the audio is digitally silent from 43.5s, while the verse was still drawn at 44.2s on
 * top of "Quran data provided by Quran Foundation", because the caption block and the credit share the safe
 * band's bottom. The rule is narrowed, not deleted: a film without a card still holds its verse to the end.
 */
export function lastVerseFrameSeconds(input: { durationSeconds: number; endCardPresent: boolean }): number {
  return input.endCardPresent
    ? Math.max(0.6, input.durationSeconds - END_CARD_SECONDS)
    : input.durationSeconds;
}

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
export const CREDIT_RULE_VERSION = 2;

/**
 * How much contrast a row must carry to be lettering rather than picture.
 *
 * This replaced an absolute brightness: a row counted as ink when any pixel was above 90. That reads the
 * frame's tone instead of the credit. On 2026-12-21 the same code measured a credit on a bright cream end
 * card as 91 px - the whole search window, because every pixel of the background was above 90 - and
 * recorded that as a pass, while on a dark end card it measured a line caught mid-fade as 3 px and refused
 * a credit that was there. Both readings were the instrument, not the film.
 *
 * A credit row always carries its own contrast: the EndCard style draws a 1 px outline and a shadow, so a
 * row that holds lettering contains both the dark edge and the light fill. Picture can carry contrast too,
 * which is why the window stays narrow and the anchor decides which run is measured.
 */
const INK_CONTRAST = 40;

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
 * A run is contiguous rows that carry lettering's own contrast - the outline and the fill in one row, so
 * the test is against the row itself rather than against a brightness the whole frame has to share. The
 * outline is ink too, so this measures what a viewer sees rather than the font size somebody asked for.
 *
 * `inkThreshold` is kept as an absolute override for callers that know their frame's tone; the default is
 * the contrast rule.
 */
export function measureCreditInkHeights(input: {
  gray: Uint8Array | ArrayLike<number>;
  width: number;
  height: number;
  anchors: readonly number[];
  inkThreshold?: number;
  contrastFloor?: number;
}): number[] {
  const { gray, width, height, anchors } = input;
  const absolute = input.inkThreshold ?? null;
  const contrastFloor = input.contrastFloor ?? INK_CONTRAST;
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
      const rowStart = y * width;
      let dark = 255;
      let light = 0;
      for (let x = 0; x < width; x += 1) {
        const value = Number(gray[rowStart + x]);
        if (value < dark) dark = value;
        if (value > light) light = value;
      }
      // Lettering is a row that is both dark and light: the outline and the fill. A bright row with no
      // lettering is flat, and a dark row with no lettering is flat too.
      const lit = light - dark >= contrastFloor && (absolute === null || light > absolute);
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
 * The same refusal, measured across the frames of one end card and judged on the best of them.
 *
 * One sample is a coin toss on a film whose end card fades in: 200 ms of `\fad` means a frame taken a
 * fifth of a second into the card can catch the lettering at half its opacity, and half a line is not a
 * measurement of the line. The render therefore samples more than one moment and keeps the largest
 * reading per anchor - a credit is readable if it is readable at any point it is on screen.
 */
export function assertCreditInkHeightsAcrossFrames(input: {
  frames: ReadonlyArray<{ gray: Uint8Array | ArrayLike<number>; width: number; height: number; atSeconds: number }>;
  anchors: readonly number[];
}): { inkHeights: number[]; floorPx: number; sampledAtSeconds: number[] } {
  const frames = input.frames.filter((frame) => frame.gray.length >= frame.width * frame.height);
  if (frames.length === 0) {
    throw new Error("end card credit was not measured: no frame came back whole.");
  }
  const height = frames[0].height;
  const floorPx = Math.round(height * END_CARD_MIN_INK_FRACTION);
  const inkHeights = input.anchors.map(() => 0);
  for (const frame of frames) {
    const measured = measureCreditInkHeights({ gray: frame.gray, width: frame.width, height: frame.height, anchors: input.anchors });
    measured.forEach((value, index) => {
      if (value > inkHeights[index]) inkHeights[index] = value;
    });
  }
  const sampledAtSeconds = frames.map((frame) => frame.atSeconds);
  const small = inkHeights.filter((ink) => ink < floorPx);
  if (small.length > 0) {
    throw new Error(
      "end card carries a credit " + small.join("/") + " px tall on a " + frames[0].width + "x" + height +
        " frame at " + sampledAtSeconds.map((at) => at.toFixed(2) + "s").join(", ") + "; the floor is " + floorPx +
        " px (" + (END_CARD_MIN_INK_FRACTION * 100).toFixed(2) + "% of the height). " +
        "A credit nobody can read is not a credit.",
    );
  }
  return { inkHeights, floorPx, sampledAtSeconds };
}


/**
 * How tall the credit is, measured against the same card without it.
 *
 * The first version asked which rows carried a pixel brighter than 90. On a dark card the credit's glyph
 * cores are thin, so it read 3 px on a 1080x1920 frame whose credit was 24 px; on a cream card every
 * background pixel is above 90, so it read the whole search window, 91 px, which is the card rather than
 * the lettering. Both directions are documented on real renders, and on 2026-12-21 a good film (الإخلاص
 * 30fda588) died terminally at attempt 3 on the dark-card reading.
 *
 * The credit is not "bright". It is what the render added: the frame with the credit differs from the
 * same frame without it, at the pixels the credit changed, and the height of that changed block is the
 * height a viewer sees - on a dark card and on a cream card alike. That question has an answer without
 * asking the pixels to recognise type, which is the same reason the clip caption gate stopped looking
 * for glyphs.
 *
 * The frames must be sampled when the card is settled. A credit drawn with \fad(200,300) sampled 0.2 s
 * in is a sample of the fade, not of the credit.
 */
export function measureCreditInkHeightsBetween(input: {
  withCredit: { gray: Uint8Array | ArrayLike<number>; width: number; height: number };
  withoutCredit: { gray: Uint8Array | ArrayLike<number>; width: number; height: number };
  anchors: readonly number[];
  /** How much a pixel has to change to count as the credit having drawn there. */
  delta?: number;
}): number[] {
  const { withCredit, withoutCredit, anchors } = input;
  const delta = input.delta ?? 12;
  const width = withCredit.width;
  const height = withCredit.height;
  if (withoutCredit.width !== width || withoutCredit.height !== height) {
    throw new Error("the two end-card frames are different sizes");
  }
  return anchors.map((anchor) => {
    const from = Math.max(0, Math.round(anchor - height * SEARCH_ABOVE));
    const to = Math.min(height - 1, Math.round(anchor + height * SEARCH_BELOW));
    const runs: Array<{ start: number; end: number }> = [];
    let start: number | null = null;
    for (let y = from; y <= to; y += 1) {
      const rowStart = y * width;
      let changed = false;
      for (let x = 0; x < width; x += 1) {
        if (Math.abs(Number(withCredit.gray[rowStart + x]) - Number(withoutCredit.gray[rowStart + x])) > delta) {
          changed = true;
          break;
        }
      }
      if (changed && start === null) start = y;
      if (!changed && start !== null) {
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
 * The same refusal, measured against the card without the credits.
 */
export function assertCreditInkHeightsBetween(input: {
  withCredit: { gray: Uint8Array | ArrayLike<number>; width: number; height: number };
  withoutCredit: { gray: Uint8Array | ArrayLike<number>; width: number; height: number };
  anchors: readonly number[];
  atSeconds: number;
}): { inkHeights: number[]; floorPx: number } {
  const floorPx = Math.round(input.withCredit.height * END_CARD_MIN_INK_FRACTION);
  const inkHeights = measureCreditInkHeightsBetween(input);
  const small = inkHeights.filter((height) => height < floorPx);
  if (small.length > 0) {
    throw new Error(
      "end card at " + input.atSeconds.toFixed(1) + "s carries a credit " + small.join("/") +
        " px tall on a " + input.withCredit.width + "x" + input.withCredit.height + " frame; the floor is " + floorPx +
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
