/**
 * A surface that paints itself dark has to declare it.
 *
 * The reading area chooses gold by surface: `--surface-gold` is the deep gold on paper and the
 * light gold under `.on-dark`. A component that paints its own dark background without
 * declaring `.on-dark` keeps the paper gold, and deep gold on a dark surface is around 2.3:1.
 *
 * That is not a theory. Measured on production at 390 on 2026-12-14, the /sections hero
 * heading came out at **2.33:1** — rgb(116,85,26) on rgb(14,38,29) — against a 3:1 floor for
 * large text, on a public page. The badge over a video thumbnail was the same defect one
 * release earlier.
 *
 * `.surface-light` is the other half of the same rule: it declares that an element that paints
 * something that looks dark (the admin's `bg-black/15` card wash) is a LIGHT surface, because the
 * paper remap paints it white and the gold under it is the deep paper gold. On 2026-12-17 the
 * video cards moved from `on-dark` to `surface-light` for exactly that reason, and this census
 * called the result five new offenders - it knew one declaration and not the other. Both declare
 * a surface; only one of them was recognised. What it must never do is stop recognising a surface
 * that declares nothing: gold on a self-painted dark background with neither class is still the
 * bug it was written for, and scripts/tests/contrast-gold-on-dark-census.test.mjs holds that.
 *
 * This is a census, not a guard, and the difference matters. It walks the JSX tags in each file
 * and lists every place gold text sits inside an element that paints its own dark background
 * without declaring `.on-dark`. It cannot tell which of those elements are inside the reading
 * area, where the paper remap applies and the finding is real, from the ones outside it - the
 * header and the footer are dark by design and their gold is correct. So it reports and does
 * not fail: 241 candidates on the first run, which is a triage list, not a verdict.
 *
 * Making it a guard needs the reading-area scoping first, and then the candidates measured the
 * way the /sections hero was: rect, computed colour, screenshot, crop, ratio.
 *
 * WHAT THE NUMBER IS NOT. This decides "dark surface" from class tokens - bg-[#0..., a
 * linear-gradient containing #0..., bg-black/ - and never samples a pixel. So the baseline count
 * is the number of elements whose classes look dark under gold, not the number of measured
 * contrast failures. Quoting it as "N contrast failures" is wrong in the same way a sweep
 * reporting 1.49:1 on an element it never rendered was wrong. It is a triage list with a ratchet
 * on it, and every entry in it still owes a pixel.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else if (path.endsWith(".tsx")) out.push(path);
  }
  return out;
}

/** Tokens that make an element paint its own dark background. */
const DARK_BG = [
  /(^|\s)bg-black\//,
  /(^|\s)bg-\[#0/,
  /(^|\s)bg-\[#1/,
  /(^|\s)bg-brand-emeraldDeep(\s|$)/,
  /linear-gradient\([^)]*#0[0-9a-f]{5}/i,
  /(^|\s)from-\[#0/,
];

const classNameOf = (attrs) => {
  const quoted = attrs.match(/className="([^"]*)"/);
  if (quoted) return quoted[1];
  const braced = attrs.match(/className=\{"([^"]*)"\}/);
  if (braced) return braced[1];
  return "";
};

const isDark = (className) => DARK_BG.some((pattern) => pattern.test(className));

const offenders = [];
// Counted so the ratchet can report a denominator: how much of the tree it actually read.
let files = 0;
let tags = 0;
let candidates = 0;

for (const path of walk("src")) {
  files += 1;
  const source = readFileSync(path, "utf8");
  const stack = [];
  // Tags only: a regex over JSX open/close markers. Text and expressions are ignored.
  for (const match of source.matchAll(/<(\/?)([A-Za-z][\w.$]*)([^>]*?)(\/?)>/g)) {
    const [, closing, tag, attrs, selfClosing] = match;
    if (!closing) tags += 1;
    if (closing) {
      stack.pop();
      continue;
    }
    const className = classNameOf(attrs);
    // Either declaration answers the question the census asks: this surface is not the paper.
    const declaresSurface = /(^|\s)(on-dark|surface-light)(\s|$)/.test(className);
    const paintsDark = isDark(className);
    const hasBareGold = /(^|\s)text-brand-gold(\s|$)/.test(className);

    if (hasBareGold) {
      candidates += 1;
      // The nearest element that paints a dark background, itself included, must declare
      // .on-dark. If nothing paints dark, the paper gold is the right ink and there is no
      // finding.
      const surface = [...stack].reverse().find((entry) => entry.paintsDark) ?? (paintsDark ? { declaresSurface } : null);
      if (surface && !surface.declaresSurface) {
        offenders.push({ path, tag, className: className.trim().slice(0, 120) });
      }
    }

    if (!selfClosing && !/^(input|img|br|hr|meta|link|source|path|circle|rect|line|polyline|polygon|ellipse|use|stop)$/i.test(tag)) {
      stack.push({ paintsDark, declaresSurface });
    }
  }
}


// --check turns the census into a ratchet: every offender not recorded in the baseline fails
// the run, and every recorded offender that has stopped offending fails it too, so the baseline
// can only shrink and cannot rot. A census that only prints is a report; this makes it a guard
// without pretending the unmeasured candidates have been judged. It prints one line with its
// denominator every run, and writes that line to the step summary when it runs in CI.
const CHECK = process.argv.includes("--check");
const BASELINE_PATH = "scripts/contrast-gold-on-dark-baseline.json";
const keyOf = (entry) => `${entry.path}|${entry.tag}|${entry.className}`;
if (CHECK) {
  const { readFileSync: read } = await import("node:fs");
  let baseline = [];
  try { baseline = JSON.parse(read(BASELINE_PATH, "utf8")); } catch { baseline = []; }
  const known = new Set(baseline);
  const current = offenders.map(keyOf);
  const added = current.filter((key) => !known.has(key));
  const fixed = baseline.filter((key) => !current.includes(key));
  // The ratchet fails closed in both directions. A new offender is red, and a recorded offender
  // that has stopped offending is red too, because an entry nobody removes becomes a permanent
  // exemption. The entry leaves in the change that fixed it, alongside that fix - never on its
  // own, deleted to turn this green.
  const summary = `gold-on-dark ratchet: ${baseline.length} recorded of ${candidates} gold-on-dark candidate(s) in ${tags} tag(s) across ${files} file(s), ${fixed.length} fixed since the baseline`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
  }
  if (fixed.length > 0) {
    console.error(`Gold-on-dark check failed: ${fixed.length} recorded offender(s) no longer offend. Remove them from ${BASELINE_PATH} in the change that fixed them, not on their own to make this pass:`);
    for (const key of fixed) console.error(`    ${key}`);
    process.exit(1);
  }
  if (added.length > 0) {
    console.error(`Gold-on-dark check failed: ${added.length} new element(s) put gold text on a dark surface without .on-dark:`);
    for (const key of added) console.error(`    ${key}`);
    console.error(`If the surface is genuinely dark, declare .on-dark on it; if it is paper, fix the ink.`);
    process.exit(1);
  }
  console.log(`Gold-on-dark check passed: no new offenders (${current.length} recorded, ${fixed.length} fixed since the baseline).`);
  process.exit(0);
}

const byArea = new Map();
for (const entry of offenders) {
  const area = entry.path.startsWith("src/app/(admin)/admin") ? "admin"
    : entry.path.startsWith("src/app/(ar)/") ? "public pages"
    : entry.path.startsWith("src/features/") ? "features"
    : "other";
  byArea.set(area, (byArea.get(area) ?? 0) + 1);
}
console.log(`Gold-on-dark census: ${offenders.length} candidate(s) where gold text sits on a self-painted dark surface without .on-dark.`);
for (const [area, count] of [...byArea].sort((a, b) => b[1] - a[1])) console.log(`  ${area}: ${count}`);
console.log("  This is a triage list. The reading-area scoping and a pixel per candidate come first; the /sections hero (2.33:1) came out of it.");
if (process.env.GOLD_CENSUS_VERBOSE) for (const entry of offenders) console.log(`    ${entry.path}  <${entry.tag}>  ${entry.className}`);
