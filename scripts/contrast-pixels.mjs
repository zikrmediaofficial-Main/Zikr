/**
 * The contrast measurement the sweep uses, kept in one place so every caller measures the
 * same way.
 *
 * Why pixels: computed styles lie about translucent layers and gradients. A card whose
 * background-color is transparent over a dark page reads as paper to a style-based check,
 * and that mistake shipped three regressions on 2026-12-11. A card whose text is a pale
 * token over a pale surface measured 1.06:1 on 2026-12-11 while every style rule looked
 * deliberate.
 *
 * Method, per text element: the background is the most common colour inside the element's
 * own box in a real screenshot; the text colour is the pixel farthest from that background
 * in the same box; the contrast is the WCAG ratio between them.
 */

export const linear = (value) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

export const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

export const contrastRatio = (a, b) => {
  const la = luminance(a[0], a[1], a[2]);
  const lb = luminance(b[0], b[1], b[2]);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * Measure one box of a decoded PNG (`pngjs` shape: {width, height, data}).
 * Returns null when the box holds nothing or falls outside the image.
 */
export const measureBox = (png, box) => {
  const { x, y, w, h } = box;
  if (x < 0 || y < 0 || x + w > png.width || y + h > png.height) return null;
  const counts = new Map();
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const i = (png.width * row + col) << 2;
      const key = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  if (counts.size === 0) return null;
  let bgKey = 0;
  let bgCount = -1;
  for (const [key, count] of counts) if (count > bgCount) { bgCount = count; bgKey = key; }
  const bg = [(bgKey >> 16) & 255, (bgKey >> 8) & 255, bgKey & 255];
  const bgLum = luminance(bg[0], bg[1], bg[2]);
  let fg = null;
  let best = -1;
  for (const key of counts.keys()) {
    const candidate = [(key >> 16) & 255, (key >> 8) & 255, key & 255];
    const distance = Math.abs(luminance(candidate[0], candidate[1], candidate[2]) - bgLum);
    if (distance > best) { best = distance; fg = candidate; }
  }
  if (!fg) return null;
  return { fg, bg, ratio: contrastRatio(fg, bg), pixels: bgCount };
};

/**
 * What a sweep should conclude from what it managed to read.
 *
 * A page that navigates under the sweep and crashes it twice is not a page that got worse,
 * and failing the deploy on it lets a flake block every change on a busy night, which is how
 * a gate ends up disabled by whoever is in a hurry. So an unread page is recorded and named,
 * and it fails the run only when it is more than a tenth of the pages asked for, or when a
 * page that measured clean in the baseline could not be read at all: that is the page whose
 * silence we cannot explain.
 */
export const sweepVerdict = ({ askedPages, unmeasured, baselinePages, tolerance = 0.1 }) => {
  const asked = Array.isArray(askedPages) ? askedPages : [];
  const unread = Array.isArray(unmeasured) ? unmeasured : [];
  const baseline = baselinePages && typeof baselinePages === "object" ? baselinePages : {};
  const reasons = [];

  const cleanInBaseline = unread.filter((entry) => {
    const recorded = baseline[entry.path];
    return Array.isArray(recorded) && recorded.every((element) => element.below === 0 || element.ratio >= (baseline.floor ?? 4.5));
  });
  for (const entry of cleanInBaseline) {
    reasons.push(`${entry.path} measured clean in the baseline and could not be read now`);
  }

  const limit = Math.floor(asked.length * tolerance);
  if (unread.length > limit) {
    reasons.push(`${unread.length} of ${asked.length} pages could not be read, above the ${limit}-page tolerance`);
  }

  return { fail: reasons.length > 0, reasons, unmeasured: unread.map((entry) => entry.path), limit };
};
