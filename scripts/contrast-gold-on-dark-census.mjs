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
 * This is a census, not a guard, and the difference matters. It walks the JSX tags in each file
 * and lists every place gold text sits inside an element that paints its own dark background
 * without declaring `.on-dark`. It cannot tell which of those elements are inside the reading
 * area, where the paper remap applies and the finding is real, from the ones outside it - the
 * header and the footer are dark by design and their gold is correct. So it reports and does
 * not fail: 241 candidates on the first run, which is a triage list, not a verdict.
 *
 * Making it a guard needs the reading-area scoping first, and then the candidates measured the
 * way the /sections hero was: rect, computed colour, screenshot, crop, ratio.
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

for (const path of walk("src")) {
  const source = readFileSync(path, "utf8");
  const stack = [];
  // Tags only: a regex over JSX open/close markers. Text and expressions are ignored.
  for (const match of source.matchAll(/<(\/?)([A-Za-z][\w.$]*)([^>]*?)(\/?)>/g)) {
    const [, closing, tag, attrs, selfClosing] = match;
    if (closing) {
      stack.pop();
      continue;
    }
    const className = classNameOf(attrs);
    const declaresOnDark = /(^|\s)on-dark(\s|$)/.test(className);
    const paintsDark = isDark(className);
    const hasBareGold = /(^|\s)text-brand-gold(\s|$)/.test(className);

    if (hasBareGold) {
      // The nearest element that paints a dark background, itself included, must declare
      // .on-dark. If nothing paints dark, the paper gold is the right ink and there is no
      // finding.
      const surface = [...stack].reverse().find((entry) => entry.paintsDark) ?? (paintsDark ? { declaresOnDark } : null);
      if (surface && !surface.declaresOnDark) {
        offenders.push({ path, tag, className: className.trim().slice(0, 120) });
      }
    }

    if (!selfClosing && !/^(input|img|br|hr|meta|link|source|path|circle|rect|line|polyline|polygon|ellipse|use|stop)$/i.test(tag)) {
      stack.push({ paintsDark, declaresOnDark });
    }
  }
}


const byArea = new Map();
for (const entry of offenders) {
  const area = entry.path.startsWith("src/app/(ar)/admin") ? "admin"
    : entry.path.startsWith("src/app/(ar)/") ? "public pages"
    : entry.path.startsWith("src/features/") ? "features"
    : "other";
  byArea.set(area, (byArea.get(area) ?? 0) + 1);
}
console.log(`Gold-on-dark census: ${offenders.length} candidate(s) where gold text sits on a self-painted dark surface without .on-dark.`);
for (const [area, count] of [...byArea].sort((a, b) => b[1] - a[1])) console.log(`  ${area}: ${count}`);
console.log("  This is a triage list. The reading-area scoping and a pixel per candidate come first; the /sections hero (2.33:1) came out of it.");
if (process.env.GOLD_CENSUS_VERBOSE) for (const entry of offenders) console.log(`    ${entry.path}  <${entry.tag}>  ${entry.className}`);
