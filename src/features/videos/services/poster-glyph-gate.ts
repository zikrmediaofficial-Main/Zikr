/**
 * Poster glyph gate: does this frame draw empty boxes instead of letters?
 *
 * A render whose caption font is missing does not fail. libass substitutes a
 * font without Arabic glyphs and draws the notdef box for every letter, so the
 * video and its poster look "successful" while every word is unreadable. Three
 * published videos shipped like that before anyone noticed.
 *
 * The signature is narrow and testable: a row of identically-sized hollow
 * rectangles. Arabic letterforms vary in width, height and stroke, so a line of
 * boxes with a single width and height, occupying most of that line, is a
 * substitution and not a script. Calibrated against 3 known-bad frames and 9
 * known-good ones from the live channel: bad frames score 9 to 11 boxes in one
 * line at 0.82 to 1.00 of that line; good frames never exceed 3 boxes or 0.33.
 */

export type PosterFrame = {
  width: number;
  height: number;
  /** One byte per pixel, 0-255, row-major. */
  gray: Uint8Array;
};

export type PosterGlyphReport = {
  /** Most identically-sized hollow boxes found on one line. */
  boxRow: number;
  /** Share of that line's connected components that are those boxes. */
  lineShare: number;
  /** Total hollow-box-shaped components in the frame. */
  boxGlyphs: number;
  /** True when the frame reads as substituted glyphs rather than text. */
  tofu: boolean;
};

type Component = { x: number; y: number; w: number; h: number; area: number };

export const POSTER_TOFU_MIN_ROW = 4;
export const POSTER_TOFU_MIN_LINE_SHARE = 0.6;

function components(mask: Uint8Array, width: number, height: number, minArea: number, maxArea: number): Component[] {
  const seen = new Uint8Array(width * height);
  const out: Component[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || seen[start]) continue;
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;
    let count = 0;
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;
    while (stack.length) {
      const index = stack.pop() as number;
      count += 1;
      const y = Math.floor(index / width);
      const x = index - y * width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const ny = y + dy;
          const nx = x + dx;
          if (ny < 0 || nx < 0 || ny >= height || nx >= width) continue;
          const next = ny * width + nx;
          if (mask[next] && !seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
      }
    }
    if (count >= minArea && count <= maxArea) {
      out.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, area: count });
    }
  }
  return out;
}

export function scorePosterGlyphs(frame: PosterFrame): PosterGlyphReport {
  const { width, height, gray } = frame;
  if (width < 32 || height < 32) return { boxRow: 0, lineShare: 0, boxGlyphs: 0, tofu: false };

  // Text is brighter than the poster behind it. Threshold each row against its
  // own 60th percentile so a dark frame and a bright one are treated alike.
  const mask = new Uint8Array(width * height);
  const rowSample = new Array<number>(width);
  for (let y = 0; y < height; y += 1) {
    const base = y * width;
    for (let x = 0; x < width; x += 1) rowSample[x] = gray[base + x];
    rowSample.sort((a, b) => a - b);
    const threshold = rowSample[Math.floor(width * 0.6)] + 22;
    for (let x = 0; x < width; x += 1) {
      if (gray[base + x] > threshold) mask[base + x] = 1;
    }
  }

  const all = components(mask, width, height, 6, 9000);
  const boxes = all.filter((c) => {
    if (c.w < 4 || c.h < 4) return false;
    const aspect = c.w / c.h;
    if (aspect < 0.6 || aspect > 1.7) return false;
    const fill = c.area / (c.w * c.h);
    if (fill < 0.12 || fill > 0.62) return false;
    const cx = c.x + Math.floor(c.w / 2);
    const cy = c.y + Math.floor(c.h / 2);
    return mask[cy * width + cx] === 0; // hollow centre
  });

  let boxRow = 0;
  let rowY = 0;
  let boxHeight = 0;
  for (const box of boxes) {
    const sameLine = boxes.filter((c) => Math.abs(c.y - box.y) <= 4 && Math.abs(c.w - box.w) <= 1 && Math.abs(c.h - box.h) <= 1);
    if (sameLine.length > boxRow) {
      boxRow = sameLine.length;
      rowY = box.y;
      boxHeight = box.h;
    }
  }
  // The share is measured against components of the same type size, not against
  // everything within a few pixels of the row.
  //
  // It used to be everything, and that made the second test able to cancel the
  // first: on 2026-12-20 two published posters carried a full line of notdef
  // boxes (27 and 18 of them, five to seven times the row threshold) and still
  // scored tofu false, because the textured background behind the caption
  // supplied enough extra components to drag the share under the floor. A test
  // whose failure condition can be cancelled by unrelated detail on the frame is
  // not a test. Components whose height is within a quarter of the box height
  // are the type on that line; a texture speck, a rule or a smaller label is not.
  // Measured on the fixtures: the box lines score 0.82 to 1.00, the large
  // display type that reads as boxes by accident scores 0.29 to 0.37.
  const sizeBand = Math.max(2, Math.round(boxHeight * 0.25));
  const lineComponents = boxRow
    ? all.filter((c) => Math.abs(c.y - rowY) <= 4 && Math.abs(c.h - boxHeight) <= sizeBand).length
    : 0;
  const lineShare = lineComponents ? boxRow / lineComponents : 0;

  return {
    boxRow,
    lineShare: Math.round(lineShare * 100) / 100,
    boxGlyphs: boxes.length,
    tofu: boxRow >= POSTER_TOFU_MIN_ROW && lineShare >= POSTER_TOFU_MIN_LINE_SHARE,
  };
}

/**
 * Glyph-sized connected components in a frame. Text produces hundreds of small
 * marks; a panel border, a divider line or a bare background produces a handful.
 * Used to prove that a frame which should carry a line of text actually does,
 * which a notdef check alone cannot do: a blank frame has no boxes either.
 */
export function countTextComponents(frame: PosterFrame): number {
  const { width, height, gray } = frame;
  if (width < 32 || height < 32) return 0;
  const mask = new Uint8Array(width * height);
  const rowSample = new Array<number>(width);
  for (let y = 0; y < height; y += 1) {
    const base = y * width;
    for (let x = 0; x < width; x += 1) rowSample[x] = gray[base + x];
    rowSample.sort((a, b) => a - b);
    const threshold = rowSample[Math.floor(width * 0.6)] + 22;
    for (let x = 0; x < width; x += 1) {
      if (gray[base + x] > threshold) mask[base + x] = 1;
    }
  }
  return components(mask, width, height, 15, 3000).filter((c) => {
    if (c.w < 4 || c.h < 4) return false;
    if (c.w > 120 || c.h > 120) return false; // a border or a divider, not a letter
    const aspect = c.w / c.h;
    return aspect >= 0.12 && aspect <= 8;
  }).length;
}
