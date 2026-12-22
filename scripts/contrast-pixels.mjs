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
 *
 * THREE OUTCOMES, NOT TWO. A box can be measured (a ratio), refused (the ink and the surface do not
 * describe the same element), or found to hold no glyph at all - and the third is not a pass and not
 * a failure. On 2026-12-21 five /admin/seerah header labels came back at 1:1 because their boxes held
 * one colour: fg and bg both rgb(20,57,53). As a ratio that is the worst number on a fine page; as a
 * pass it would hide a real one. So measureBox returns `noGlyph` with a null ratio, and every caller
 * prints the refusal and records nothing. The one case that stays a real 1:1 is a box where the
 * browser declares ink equal to its own surface: that is text painted invisible, and it must still
 * be caught.
 *
 * A THIN GLYPH READS BELOW ITS DECLARED COLOUR, and that is a false positive to know about
 * rather than a defect to chase. A 12px "/" has almost no solid core: the darkest pixel in its
 * box is ink blended with the paper behind it. On 2026-12-17 the admin breadcrumb separators
 * computed 5.92:1 from `ink-faint` and measured 2.85 and 3.11:1 from their pixels, on every
 * admin route, while the words either side of them measured their declared ratios. So when a
 * one- or two-character element lands just under the floor, check whether it is a thin glyph
 * before you change its colour: if it is, the honest options are to darken it until its blended
 * core clears (what #832 did, three elements, no instrument change) or to measure it against its
 * declared ink instead of its edge pixels - and that second one moves every number this module
 * has ever produced, so it is a decision, not a fix.
 */

// The least share of a box a colour must cover to be treated as the surface behind the text.
//
// Not a quarter: on 2026-12-15 the /en/prophets-style card was genuinely a 15% surface under a
// 70% glyph blend, and a quarter-floor would refuse that real reading. The rounded button on
// /en/hadith on 2026-12-17 recorded 3%, which is a corner, not a surface. Ten percent separates
// the two cases this instrument has actually seen, and the number is written down here so the
// next person can move it with the evidence in front of them.
export const SURFACE_COVERAGE_FLOOR = 0.1;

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
export const measureBox = (png, box, ink = null) => {
  const { x, y, w, h } = box;
  if (x < 0 || y < 0 || x + w > png.width || y + h > png.height) return null;
  // Read the inside of the box, not its edges. A rounded or inset element does not fill its own
  // rectangle, so the corners carry the surface behind it and the dominant colour becomes a
  // mixture of two surfaces. That mixture is what produced "2.05:1" for a black-on-gold button
  // that is really 9.24:1. The inset is small and capped, so a one-line label is still read.
  // A fraction of the box, capped, and never more than a fifth of it: on a 112x17 badge the old
  // min(25% height, 6) left 9 of 17 rows - the rows the text is in - so the sample was the text rather
  // than the element. A tenth keeps the rounded corners out of a tall box and still reads the content
  // rows of a small one.
  const insetX = Math.max(1, Math.min(Math.round(w * 0.1), 6));
  const insetY = Math.max(1, Math.min(Math.round(h * 0.1), 6));
  const left = x + insetX;
  const top = y + insetY;
  const right = x + w - insetX;
  const bottom = y + h - insetY;
  const counts = new Map();
  let total = 0;
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) {
      const i = (png.width * row + col) << 2;
      const key = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
      counts.set(key, (counts.get(key) ?? 0) + 1);
      total += 1;
    }
  }
  if (counts.size === 0 || total === 0) return null;
  let bgKey = 0;
  let bgCount = -1;
  for (const [key, count] of counts) if (count > bgCount) { bgCount = count; bgKey = key; }

  // A box that is mostly glyphs does not contain a surface: most of its pixels are blends of
  // the ink and whatever is behind it. On 2026-12-15 the homepage video card reported a
  // background of rgb(161,155,129) for a line of ink rgb(230,215,179), and 0.7 x the ink over
  // black is (161,150,125) - the box was reading the text as its own background and calling a
  // 7.5:1 card a 1.96:1 regression. So when a declared ink is given and the dominant colour is
  // itself ink-contaminated (closer to the ink than half the box's widest spread), the surface
  // is taken from the colours that are not: the most common one at least half the maximum
  // distance from the ink. When the dominant colour is not ink-contaminated nothing changes,
  // which is every measurement that was already right.
  if (Array.isArray(ink) && ink.length >= 3) {
    const distanceFromInk = (key) => {
      const dr = ((key >> 16) & 255) - ink[0];
      const dg = ((key >> 8) & 255) - ink[1];
      const db = (key & 255) - ink[2];
      return Math.sqrt(dr * dr + dg * dg + db * db);
    };
    let spread = 0;
    for (const key of counts.keys()) spread = Math.max(spread, distanceFromInk(key));
    if (spread > 0 && distanceFromInk(bgKey) < spread * 0.5) {
      const floor = spread * 0.5;
      let surfaceKey = null;
      let surfaceCount = -1;
      for (const [key, count] of counts) {
        if (distanceFromInk(key) < floor) continue;
        if (count > surfaceCount) { surfaceCount = count; surfaceKey = key; }
      }
      if (surfaceKey !== null) { bgKey = surfaceKey; bgCount = surfaceCount; }
    }
  }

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
  // No glyph found is a third state, not a ratio.
  //
  // On 2026-12-21 a capture of /admin/seerah reported five header labels at 1:1 - fg and bg both
  // rgb(20,57,53), the header's own green. The box was 17x17 and held no glyph pixel the sampler
  // could see, so the farthest colour from the surface was the surface. A 1:1 ratio is not a
  // measurement of anything: it is an absence wearing a measurement's clothes, and recorded into a
  // baseline it would have put five failures on a page that is fine.
  const identical = fg[0] === bg[0] && fg[1] === bg[1] && fg[2] === bg[2];
  if (identical) {
    // Unless the browser itself says the ink is this colour. Then the box does hold the ink, painted
    // in its own surface, and that is a real 1:1 - the worst colour on a page must not be able to
    // leave the count through the same door as an unreadable capture. With no declared ink, pixels
    // alone cannot tell invisible text from no text, so the box is refused rather than guessed at.
    const declared = Array.isArray(ink) && ink.length >= 3 && ink.every((value) => typeof value === "number");
    const inkIsSurface = declared && Math.sqrt(
      (ink[0] - bg[0]) ** 2 + (ink[1] - bg[1]) ** 2 + (ink[2] - bg[2]) ** 2,
    ) <= INK_PRESENCE_TOLERANCE;
    if (!inkIsSurface) {
      return { fg, bg, ratio: null, noGlyph: true, pixels: bgCount, coverage: bgCount / total, colors: counts };
    }
  }
  // THE SHARE OF THE BOX, NOT OF THE CROP.
  //
  // The inset above exists to choose the colour - it keeps the rounded corners out of the vote - and
  // it must not also decide the denominator. On 2026-12-22 a 40x20 box with a genuine 15% surface
  // measured 0.094 because the crop dropped the columns the surface sat in, and 0.094 is under the
  // floor: a real surface refused as a sliver by the same measurement that was meant to rescue it.
  // So the crop picks the colour and the whole box counts it.
  let bgInBox = 0;
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const i = (png.width * row + col) << 2;
      const key = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
      if (key === bgKey) bgInBox += 1;
    }
  }
  const coverage = bgInBox / Math.max(1, w * h);
  // THE MEDIAN ROW, NOT THE WHOLE BOX.
  //
  // On 2026-12-21 the fixture's pale badge - a 10px label in a 112x17 pill - measured 0.503 coverage and
  // was refused as a sliver, while its fill covers 59.0% of its own box. Half of that gap was the crop:
  // min(20% width, 6) by min(25% height, 6) on a 112x17 badge left the rows the text is in, so the vote
  // was taken over the text rather than the fill. The crop is now a tenth of each axis, capped at six
  // (2026-12-22), and the fraction is counted over the whole box rather than the crop. What remains is
  // the honest question a whole-box fraction asks of a small labelled control: a row that carries both
  // the fill and its letters is only partly fill, so the same badge is measured per row and taken at the
  // median as well - 0.84 by row, 0.65 by box. A genuine sliver - the rounded button's 3% corner on
  // 2026-12-17 - stays at 0.03 on every row it touches and under the floor both ways. One floor then
  // covers both, and it is the one this module already had.
  const rowShares = [];
  for (let row = y; row < y + h; row++) {
    let hits = 0;
    for (let col = x; col < x + w; col++) {
      const i = (png.width * row + col) << 2;
      const key = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
      if (key === bgKey) hits += 1;
    }
    rowShares.push(hits / Math.max(1, w));
  }
  rowShares.sort((a, b) => a - b);
  const rowCoverage = rowShares.length ? rowShares[Math.floor(rowShares.length / 2)] : 0;
  // A colour that covers a sliver of the box is not the surface the element sits on. On
  // 2026-12-17 the /en/hadith "Go to search" button - cream on a deep green fill with a 12px
  // radius - was reported as cream on rgb(228,225,218) at 1.14:1, with a coverage of 0.03: the
  // sweep had picked the light card visible through the rounded corners, because the dominant
  // colour was glyph-contaminated and the fallback took the most common colour far from the ink,
  // which was that sliver. The button measures 7.95:1. So a chosen surface under a quarter of
  // the box is refused rather than turned into a failure: it is not a reading about a surface.
  // Refuse only when BOTH readings call it a sliver. A gradient's surface colour covers a small share of
  // the whole box but fills most of every row it appears in; a 3% corner covers neither. Requiring both to
  // be under the floor keeps the gradient measurable and still refuses the corner.
  const lowCoverage = coverage < SURFACE_COVERAGE_FLOOR && rowCoverage < SURFACE_COVERAGE_FLOOR;
  return { fg, bg, ratio: contrastRatio(fg, bg), pixels: bgCount, coverage, rowCoverage, lowCoverage, straddles: rowCoverage < 0.5, colors: counts };
};

/**
 * Is the ink the browser declared actually in the box we sampled?
 *
 * The sweep pairs a computed ink with a pixel surface. When the two describe the same element
 * that is the honest reading: the ink is what the browser says it paints, the surface is what
 * the screenshot shows behind it. When they describe different places on the page it is a
 * number about nothing.
 *
 * On 2026-12-15 that happened: the /en/prophets badge recorded ink rgb(225,203,156), which is
 * the correct gold, against surface rgb(251,247,239), the page paper, on an element that sits
 * on a dark gradient card and measures 7.04:1 in a real browser. A paper-coloured box cannot
 * contain that ink, so the box was not the element's box, and nothing said so. The number read
 * as a 1.49:1 regression, the deploy rolled back, and a fix was written for a defect that did
 * not exist.
 *
 * So a measurement now has to show that the ink it used is in the box it sampled. Distance is
 * Euclidean in 8-bit RGB; 24 is far below the gap between any ink and any surface that would
 * matter, and far above antialiasing.
 */
export const INK_PRESENCE_TOLERANCE = 24;

export const inkPresence = (colors, ink) => {
  if (!colors || !ink) return null;
  let best = Infinity;
  for (const key of colors.keys()) {
    const dr = ((key >> 16) & 255) - ink[0];
    const dg = ((key >> 8) & 255) - ink[1];
    const db = (key & 255) - ink[2];
    const distance = Math.sqrt(dr * dr + dg * dg + db * db);
    if (distance < best) best = distance;
  }
  return { nearest: Math.round(best), present: best <= INK_PRESENCE_TOLERANCE };
};

/**
 * Composite a colour that may carry alpha over an opaque background, in 8-bit sRGB.
 */
export const composite = (fg, bg) => {
  const a = typeof fg[3] === "number" ? fg[3] : 1;
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
  ];
};

/**
 * Measure one element the way a reader sees it: the surface from pixels, the ink from the
 * browser's own computed colour.
 *
 * Why not pixels for the ink: the box is the element's rectangle, and a rounded or inset
 * element does not fill it. A gold pill with black text on a white card puts white card
 * pixels in its own box, so "the pixel farthest from the gold" is the card and the method
 * reports 2.05:1 for a button that is really 9.24:1. That is not a page defect and a gate
 * that believes it makes work for a human and eventually gets switched off.
 *
 * Why not computed styles for the surface: a translucent or gradient layer over another
 * layer reads as its own declaration, not as what painted. Pixels are the only honest
 * source for the background, so the background stays pixel-derived and the ink is
 * composited over it when the colour carries alpha.
 *
 * The pure pixel ratio is kept beside it as a second opinion, and reported when the two
 * disagree.
 */
export const measureElement = (png, box, color, opacity = 1) => {
  const declaredInk = Array.isArray(color) && color.length >= 3 && color.every((value) => typeof value === "number")
    ? color.slice(0, 3)
    : null;
  const pixel = measureBox(png, box, declaredInk);
  if (!pixel) return null;
  // No glyph in the box: nothing to measure. Carried through every caller as its own state so it
  // can never be turned into a ratio by arithmetic downstream.
  if (pixel.noGlyph) {
    // Nothing was measured, so there is no ratio - but the distance from the ink the browser declared
    // to the nearest colour in the box is still the most useful thing anyone can be told about it:
    // it says whether the capture missed the element or the element has no text to read.
    const presence = declaredInk ? inkPresence(pixel.colors, declaredInk) : null;
    return { bg: pixel.bg, fg: pixel.fg, ink: declaredInk, ratio: null, pixelRatio: null, noGlyph: true, coverage: pixel.coverage, lowCoverage: false, straddles: pixel.straddles, verified: false, degenerate: false, inkDistance: presence ? presence.nearest : null };
  }
  if (!Array.isArray(color) || color.length < 3 || color.some((value) => typeof value !== "number")) {
    return { bg: pixel.bg, fg: pixel.fg, ratio: pixel.ratio, pixelRatio: pixel.ratio, ink: null, coverage: pixel.coverage, rowCoverage: pixel.rowCoverage, lowCoverage: pixel.lowCoverage, straddles: pixel.straddles };
  }
  // The computed colour is the ink the element declares, not the ink the page paints. An ancestor
  // with `opacity` fades the whole subtree, and a computed colour does not carry that: a disabled
  // button at 0.72 painting cream over a dark card declares cream and paints cream at 72%. Measured
  // on 2026-12-17, that is exactly what refused five elements on the video studio - the ink-presence
  // check was right to refuse, because the box did not contain the ink it declared.
  //
  // So the declared ink is faded by the element's own opacity times every ancestor's, before the
  // presence check. The rule that refuses an ink the box does not contain is unchanged and stays
  // where it is: this only changes which ink is declared.
  const flat = composite(color, pixel.bg);
  const fade = Number.isFinite(opacity) && opacity >= 0 && opacity < 1 ? opacity : 1;
  const ink = fade === 1 ? flat : [
    Math.round(flat[0] * fade + pixel.bg[0] * (1 - fade)),
    Math.round(flat[1] * fade + pixel.bg[1] * (1 - fade)),
    Math.round(flat[2] * fade + pixel.bg[2] * (1 - fade)),
  ];
  // A folded ink that lands on its own surface is not a faint reading, it is the absence of one:
  // there is no text to measure, and a ratio between two nearly identical colours says nothing
  // about legibility. It is refused rather than passed or failed, so the fade cannot be a route to
  // a green sweep.
  const inkToSurface = Math.sqrt(
    (ink[0] - pixel.bg[0]) ** 2 + (ink[1] - pixel.bg[1]) ** 2 + (ink[2] - pixel.bg[2]) ** 2,
  );
  // Only a fade can make the ink land on its own surface. At full opacity an ink equal to the
  // surface is a real 1:1 element and must be reported as below the floor, not turned into an
  // unverified one - refusing it would be a way for the worst possible colour to escape the count.
  const degenerate = fade < 1 && inkToSurface <= INK_PRESENCE_TOLERANCE;
  const presence = inkPresence(pixel.colors, ink);
  return {
    bg: pixel.bg,
    fg: ink,
    ink,
    pixelFg: pixel.fg,
    ratio: contrastRatio(ink, pixel.bg),
    pixelRatio: pixel.ratio,
    coverage: pixel.coverage,
    rowCoverage: pixel.rowCoverage,
    lowCoverage: pixel.lowCoverage,
    straddles: pixel.straddles,
    // `verified` is not "the ratio is good". It is "the ink and the surface describe the same
    // element". A measurement that cannot say that is not a pass and not a failure.
    verified: degenerate ? false : presence ? presence.present : null,
    inkDistance: presence ? presence.nearest : null,
    // Named separately from `verified` so the artifact can say why: an ink that composites onto its
    // own surface is a different failure from an ink the box does not contain.
    degenerate,
    opacity: fade,
  };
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

  // A page that cannot be measured fails the sweep. The fraction is the tolerance for a big sweep -
  // ten percent - and on a small one it collapses to zero, which is the right direction: the admin
  // surface asks for 8 pages and floor(8 * 0.1) is 0, so one unread page fails. A floor of one was
  // tried and removed on 2026-12-17: it let a page through unlooked at, which is the same defect as
  // an instrument reporting a pass it never measured.
  const limit = Math.floor(asked.length * tolerance);
  if (unread.length > limit) {
    reasons.push(`${unread.length} of ${asked.length} pages could not be read, above the ${limit}-page tolerance`);
  }

  return { fail: reasons.length > 0, reasons, unmeasured: unread.map((entry) => entry.path), limit };
};

/**
 * Is this response a document the sweep should measure?
 *
 * /llms.txt is text/plain by design, and on 2026-12-12 measuring it reported "no measurable
 * text" and failed the pull-request job on a route no reader ever sees as a page. A route that
 * is not HTML is not a page that got worse, so it is named and skipped rather than counted.
 *
 * An unknown or missing content type is measured, not skipped: silence is not evidence that a
 * route is not a document, and the sweep must not lose a page to a header the host forgot.
 */
export const isHtmlDocument = (contentType) => {
  if (typeof contentType !== "string" || contentType.trim() === "") return true;
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (type === "text/html" || type === "application/xhtml+xml") return true;
  // Only a type that is positively not a document is skipped. Anything unrecognised is measured:
  // skipping a page we do not understand would hide a defect instead of naming one.
  const notDocuments = [
    "text/plain",
    "application/json",
    "text/json",
    "text/xml",
    "application/xml",
    "application/rss+xml",
    "application/atom+xml",
    "text/csv",
    "text/markdown",
    "text/yaml",
    "application/yaml",
    "text/javascript",
    "application/javascript",
  ];
  return !notDocuments.includes(type);
};

/**
 * The exit code the sweep owes its caller.
 *
 * This is a function, and it is exported, because the sweep once had the below-floor verdict
 * written after the artifact and reachable only when no artifact was asked for: a run that
 * saved its results reported success while it had measured failures. Whether a run is green is
 * a decision, so the decision lives in one place that a test can pin.
 */
export const sweepOutcome = ({ verdict = null, failures = 0, emptyPages = [], unreadPages = [] } = {}) => {
  // A page that rendered nothing, or an element below the floor, is a measurement of something
  // that is wrong. Silence is not: it is a measurement that did not happen.
  if (failures > 0) return "fail";
  const empty = Array.isArray(emptyPages) ? emptyPages.length : 0;
  const unread = Array.isArray(unreadPages) ? unreadPages.length : 0;
  // ONE PAGE THAT DID NOT RENDER IS NOT A REGRESSION WHEN THE HOST WAS REFUSING PAGES, 2026-12-22.
  //
  // Run 51105379564 swept eight pages, took two 503s from the host, and found /en/videos with
  // zero text elements. Nothing on any page was below the floor. This helper called the empty
  // page a fail, the workflow published verdict=fail, and the rollback took the newest code off
  // production over a page nobody had measured as wrong - the likeliest reason it rendered
  // nothing is the same switch that refused the other two pages a few seconds earlier.
  //
  // The rule now: an empty page still fails the run when the sweep got a clean look at the site,
  // and is unmeasured when that same sweep was already refused pages, because then it is the
  // refusal wearing a 200. A below-floor element fails either way: that one was read.
  if (empty > 0 && unread === 0) return "fail";
  const silence = Array.isArray(verdict?.reasons) ? verdict.reasons : [];
  // verdict.fail with no reasons is still a failed verdict, and it must never read as green: the
  // old helper returned 1 on the flag alone, and an older caller that only sets the flag would
  // otherwise pass here. Silence is the default reading of that flag.
  if (empty > 0 || silence.length > 0 || verdict?.fail === true) return "unmeasured";
  return "pass";
};

export const sweepExitCode = ({ failures = 0, emptyPages = [], unreadPages = [], verdict = null, kind = null } = {}) => {
  // The unread pages are forwarded, not dropped: a caller that names the pages the host refused
  // is the only caller that can tell an empty page apart from a refused one.
  const outcome = kind ?? sweepOutcome({ verdict, failures, emptyPages, unreadPages });
  // Unmeasured keeps its own code and still fails closed. A run that could not read the pages
  // must not be green, and a reader of the log must not have to work out whether it was green
  // for the right reason: 2 says "the host would not let me measure", 1 says "I measured, and
  // something is below the floor".
  if (outcome === "unmeasured") return 2;
  if (outcome === "fail") return 1;
  return 0;
};

/**
 * Can this element be read in the viewport as it stands?
 *
 * Two fixed bands paint over a page: the header at the top and the tab bar at the bottom. An
 * element under either one is measured against the band, not against its own surface, which is
 * what reported a cream-on-deep-green tab label as the background of every paragraph in the last
 * 77px of a slice. Such an element is not skipped: the sweep scrolls it above the band and reads
 * it there, so the bottom of the page is still measured.
 */
export const isMeasurableInPlace = ({ top, bottom, viewportHeight, topBand = 0, bottomBand = 0 }) => {
  if (!Number.isFinite(top) || !Number.isFinite(bottom) || !Number.isFinite(viewportHeight)) return false;
  if (top < topBand) return false;
  if (bottom > viewportHeight - bottomBand) return false;
  return true;
};
