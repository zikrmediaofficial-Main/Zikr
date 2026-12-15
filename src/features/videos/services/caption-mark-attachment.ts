import type { PosterFrame } from "./poster-glyph-gate";

/**
 * Are the marks on their letters?
 *
 * On 2026-12-14 a Quran verse published with every diacritic detached: the fathas, dammas and
 * shukuns floated in an evenly spaced row above the words while the letters themselves were
 * shaped, joined and bare. Every check in the chain was green. The font file was present, the
 * family was one the renderer vendors, the probe proved Arabic glyphs reached the frame, and the
 * poster gate found no notdef boxes. None of them looked at where a mark sits relative to the
 * letter it belongs to, so none of them could see it.
 *
 * The renderer is libass 0.17.5 on HarfBuzz 2.7.4. HarfBuzz returns the mark offsets that place
 * each mark on its base (`yoff` -161 to -196 units for Noto Naskh Arabic at 1000 upem), and the
 * frame shows those offsets are not applied: the marks stay at the height the font designs them
 * for unpositioned fallback. It is the renderer, not the face, and no face escapes it. Noto Naskh
 * designs its marks high, so the loss is a detached row; Amiri designs them nearer the letter, so
 * the loss is smaller and on some verses invisible. On 30:17 in Amiri it is neither: 16 of 27
 * marks sit away from where a renderer that applies the offsets puts them.
 *
 * That is why this check measures more than one verse. It reads the marks' positions out of the
 * frame and compares them against reference layouts read from frames where the marks are where
 * they belong. A render whose marks have moved is a render whose marks are not on their letters.
 * It is a reference-frame check, not a font-agnostic proof: no pixel measure I calibrated
 * separated attached from detached for every face, and a check that cannot fail on the frame that
 * shipped is not a check. On the current renderer the 30:17 reference is failed by every Quran
 * render, which is the true state of the pipeline until libass is upgraded.
 */

export type MarkPoint = { x: number; y: number };

export type MarkLayout = {
  /** Every small glyph in the frame - diacritics and letter dots - ordered left to right. */
  marks: MarkPoint[];
  /** The band the letter bodies occupy. */
  letters: { x0: number; x1: number; y0: number; y1: number };
};

export type MarkAttachmentReport = {
  marks: number;
  /** Marks with no counterpart in the reference within tolerance. */
  moved: number;
  /** Largest displacement, as a share of the letter band's height. */
  worst: number;
  attached: boolean;
};

/** A pixel is ink above this; the captions are white on a dark panel. */
export const MARK_INK_THRESHOLD = 150;

/**
 * How far a mark may move before it counts as off its letter, as a share of the letter band's
 * height. At the Quran preset's 64px verse this is about 4px.
 *
 * Measured on the five Quran caption fixtures (scripts/tests/fixtures/caption-marks), which are
 * the same face and weight through the two shaping modes:
 *
 *   tolerance   attached frames   SIMPLE-shaping frames
 *   0.25        0/22, 0/23        12/22, 7/23, 16/23
 *   0.15        0/22, 0/23        18/22, 14/23, 22/23
 *   0.10        0/22, 0/23        20/22, 15/23, 22/23
 *
 * The correct frames sit at zero at every tolerance, so tightening costs no correct render and
 * makes the wrong ones louder. It is 0.15 rather than 0.10 because a false refusal stops
 * publishing, and an antialiased mark that splits in two must not be able to cause one.
 */
export const MARK_TOLERANCE = 0.15;

/** Share of the reference's marks that may be missing before the frame is refused. */
export const MARK_COUNT_TOLERANCE = 0.25;

/** How many marks may be off their letter before the frame is refused, at least. */
export const MARK_MOVED_FLOOR = 2;

/** Share of the reference's marks that may be off their letter before the frame is refused. */
export const MARK_MOVED_SHARE = 0.2;

type Component = { area: number; x0: number; x1: number; y0: number; y1: number };

function components(frame: PosterFrame, threshold: number): Component[] {
  const { width, height, gray } = frame;
  const seen = new Uint8Array(width * height);
  const out: Component[] = [];
  const stack: number[] = [];
  for (let start = 0; start < gray.length; start += 1) {
    if (gray[start] <= threshold || seen[start]) continue;
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;
    let area = 0;
    let x0 = width;
    let x1 = -1;
    let y0 = height;
    let y1 = -1;
    while (stack.length) {
      const index = stack.pop() as number;
      area += 1;
      const y = Math.floor(index / width);
      const x = index - y * width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const ny = y + dy;
          const nx = x + dx;
          if (ny < 0 || nx < 0 || ny >= height || nx >= width) continue;
          const next = ny * width + nx;
          if (gray[next] > threshold && !seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
      }
    }
    out.push({ area, x0, x1, y0, y1 });
  }
  return out;
}

/**
 * The marks and the letter band in one frame.
 *
 * A letter body is a component with real mass - the connected cursive of an Arabic word, or a
 * single tall letter. A mark is everything smaller: the fatha, the damma, the shadda, and the
 * dots that belong to letters like ب and ن. Splitting on mass rather than on height keeps the
 * dots on the letter side of the line where a reader would put them.
 */
export function markLayout(frame: PosterFrame, threshold = MARK_INK_THRESHOLD): MarkLayout | null {
  const all = components(frame, threshold);
  if (all.length === 0) return null;
  const largest = all.reduce((max, c) => Math.max(max, c.area), 0);
  const letterFloor = Math.max(60, largest * 0.12);
  const letters = all.filter((c) => c.area >= letterFloor);
  if (letters.length === 0) return null;
  const marks = all
    .filter((c) => c.area < letterFloor)
    .map((c) => ({ x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2 }))
    .sort((a, b) => a.x - b.x);
  return {
    marks,
    letters: {
      x0: Math.min(...letters.map((c) => c.x0)),
      x1: Math.max(...letters.map((c) => c.x1)),
      y0: Math.min(...letters.map((c) => c.y0)),
      y1: Math.max(...letters.map((c) => c.y1)),
    },
  };
}

/** Positions in units of the letter band's height, so a resize does not move them. */
function normalise(layout: MarkLayout): MarkPoint[] {
  const scale = Math.max(1, layout.letters.y1 - layout.letters.y0);
  return layout.marks.map((m) => ({
    x: (m.x - layout.letters.x0) / scale,
    y: (m.y - layout.letters.y0) / scale,
  }));
}

/**
 * Compare a frame's marks against a reference layout for the same text.
 *
 * Each reference mark is matched to the nearest mark in the frame; a mark with no counterpart
 * inside the tolerance has moved, and a frame that has moved most of them is not the reference
 * face's layout. A frame that draws far fewer marks has lost them altogether, which is also a
 * refusal: an unmarked verse is as wrong as a misplaced one.
 */
export function compareMarkLayout(
  frame: PosterFrame,
  reference: MarkLayout,
  options: { tolerance?: number; countTolerance?: number; threshold?: number } = {},
): MarkAttachmentReport | null {
  const actual = markLayout(frame, options.threshold ?? MARK_INK_THRESHOLD);
  if (!actual) return null;
  const tolerance = options.tolerance ?? MARK_TOLERANCE;
  const countTolerance = options.countTolerance ?? MARK_COUNT_TOLERANCE;
  const want = normalise(reference);
  const got = normalise(actual);
  let moved = 0;
  let worst = 0;
  for (const mark of want) {
    let nearest = Number.POSITIVE_INFINITY;
    for (const candidate of got) {
      const dx = candidate.x - mark.x;
      const dy = candidate.y - mark.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < nearest) nearest = distance;
    }
    if (nearest > tolerance) moved += 1;
    if (nearest > worst) worst = nearest;
  }
  const missing = Math.abs(got.length - want.length) / Math.max(1, want.length) > countTolerance;
  const allowance = Math.max(MARK_MOVED_FLOOR, Math.ceil(want.length * MARK_MOVED_SHARE));
  return {
    marks: actual.marks.length,
    moved,
    worst,
    attached: !missing && moved <= allowance,
  };
}

/** The render-path assertion: a frame whose marks are not where the verified face puts them. */
export function assertCaptionMarksAttached(
  frame: PosterFrame,
  reference: MarkLayout,
  family: string,
): MarkAttachmentReport {
  const report = compareMarkLayout(frame, reference);
  if (!report) {
    throw new Error(
      "caption marks: nothing was drawn with \"" + family + "\", so the mark check proves nothing " +
        "about it. Check the probe frame before trusting this render.",
    );
  }
  if (!report.attached) {
    throw new Error(
      "caption marks: \"" + family + "\" drew " + report.marks + " marks, " + report.moved +
        " of them away from where the verified face puts them (worst " + report.worst.toFixed(2) +
        " of the letter height). That is the detached-mark defect: the diacritics are not on " +
        "their letters, and a Quran verse rendered this way must not publish.",
    );
  }
  return report;
}
