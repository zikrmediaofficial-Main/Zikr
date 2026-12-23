/**
 * Contrast gate.
 *
 * A reader photographed the recitation screen on 2026-12-09 and could not read
 * the explanatory paragraph, and the two buttons above it read as one dark block.
 * Measured, those were 1.01:1 and 1.68:1. This test is the part that stops the
 * class of bug from coming back: every text token is measured against the
 * surfaces it is actually painted on, and the two mechanisms that produced those
 * two numbers are asserted by shape, not by eye.
 *
 * WCAG 2.1: 4.5:1 for body text, 3:1 for large text (>= 24px, or >= 18.66px bold).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const tokens = readFileSync("src/styles/tokens.css", "utf8");
const globals = readFileSync("src/app/globals.css", "utf8");
const button = readFileSync("src/components/ui/button.tsx", "utf8");

function tokenValue(name: string): string {
  const match = tokens.match(new RegExp(`--${name}:\\s*([^;]+);`));
  assert.ok(match, `token --${name} must be declared in src/styles/tokens.css`);
  return match![1].trim();
}

function rgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  assert.equal(value.length, 6, `expected a 6-digit hex colour, got ${hex}`);
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance(color: [number, number, number]): number {
  const channel = (value: number) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color[0]) + 0.7152 * channel(color[1]) + 0.0722 * channel(color[2]);
}

function contrast(a: string, b: string): number {
  const la = luminance(rgb(a));
  const lb = luminance(rgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const surfaces = {
  paper: tokenValue("paper"),
  sunk: tokenValue("paper-sunk"),
  raised: tokenValue("paper-raised"),
};

// Every token the app uses as body text, measured on every surface it can land on.
const bodyTextTokens = ["text", "muted", "ink", "ink-soft", "ink-faint", "gold-strong"];
const failures: string[] = [];
for (const name of bodyTextTokens) {
  const value = tokenValue(name);
  for (const [surfaceName, surface] of Object.entries(surfaces)) {
    const ratio = contrast(value, surface);
    if (ratio < 4.5) failures.push(`--${name} ${value} on --${surfaceName} ${surface} = ${ratio.toFixed(2)}:1 (needs 4.5:1)`);
  }
}
assert.deepEqual(failures, [], `body-text tokens below the contrast floor:\n  ${failures.join("\n  ")}`);

// Gold used as type inside the reading area: the deep gold, not the decorative one.
const surfaceGold = globals.match(/--surface-gold:\s*(\d+),\s*(\d+),\s*(\d+);/);
assert.ok(surfaceGold, "#main-content must declare --surface-gold for gold text on paper");
const goldHex = "#" + [1, 2, 3].map((i) => Number(surfaceGold![i]).toString(16).padStart(2, "0")).join("");
for (const [surfaceName, surface] of Object.entries({ paper: surfaces.paper, sunk: surfaces.sunk })) {
  const ratio = contrast(goldHex, surface);
  assert.ok(
    ratio >= 4.5,
    `gold text ${goldHex} on ${surfaceName} ${surface} = ${ratio.toFixed(2)}:1; gold as type must reach 4.5:1, so use the deep gold and keep the decorative gold for fills`,
  );
}

// The mechanism behind the unreadable paragraph: a hard-coded near-white that
// assumed the old dark surface. It must follow --surface-ink instead.
const arabicMuted = globals.match(/\.arabic-muted\s*\{[^}]*color:\s*([^;]+);/);
assert.ok(arabicMuted, ".arabic-muted must be declared");
assert.match(
  arabicMuted![1],
  /var\(--surface-ink/,
  `.arabic-muted must derive its colour from --surface-ink so it follows the surface; a fixed colour measured 1.01:1 on paper (got: ${arabicMuted![1].trim()})`,
);
assert.ok(
  /#main-content \.on-dark\s*\{[^}]*--surface-ink:\s*246,\s*240,\s*229;/.test(globals),
  "a dark panel inside the reading area must set --surface-ink back to cream, or its muted text turns into dark ink on a dark fill",
);

// The mechanism behind the invisible button, found on /en/hadith on 2026-12-20:
// `bg-brand-emerald` generates no CSS rule at all, so a variant that relied on it painted
// cream on the page's near-white paper (measured 1.06:1). The fill and the text are
// written literally now, and `on-dark` is gone: it asks for cream text without owning a
// surface, which is the second half of the same failure.
assert.match(
  button,
  /secondary:\s*\n?\s*"[^"]*bg-\[#0E4B45\][^"]*text-\[#F6F0E5\]/,
  "the secondary button must declare its own deep-green fill and cream text literally: `bg-brand-emerald` generates no rule, so relying on it paints the label on whatever surface it sits on",
);
assert.ok(
  !/secondary:\s*\n?\s*"[^"]*on-dark/.test(button),
  "the secondary button must not carry `on-dark`: it asks for cream text without owning a surface, which is how the label ended up cream on paper",
);
assert.match(
  button,
  /primary:\s*\n?\s*"[^"]*bg-brand-gold[^"]*text-brand-emeraldDeep/,
  "the primary button keeps deep ink on gold, which measures 4.66:1",
);

// Every brand colour the app uses as type must have a paper-safe mapping inside the
// reading area. `text-brand-goldSoft` had none, and measured 1.03:1 on the hadith
// source chips, which is the same failure as the muted helper text.
for (const utility of ["text-brand-cream", "text-brand-gold", "text-brand-goldSoft"]) {
  assert.ok(
    globals.includes(`[class~="${utility}"]`),
    `${utility} is used as type, so #main-content must remap it for paper; without a mapping the decorative colour is painted on a light surface`,
  );
}

// Gold at reduced alpha is still gold text: the floor has to clear the surfaces it
// lands on, including the sunk card where a link actually sits.
// The old window measured the distance between two strings: 220 characters between the selector
// and the colour. A comment above the declaration grew past that and the test failed with the
// alpha unchanged at 0.9 on both sides. Read the rule's own block instead of guessing its width.
const goldBlock = globals.match(/#main-content \[class~="text-brand-gold\/40"\][^{]*\{([\s\S]*?)\}/);
assert.ok(goldBlock, "the reduced-alpha gold rule must exist inside #main-content");
const goldAlpha = goldBlock![1].match(/color:\s*rgba\(var\(--surface-gold\),\s*([\d.]+)\)/);
assert.ok(goldAlpha, "the reduced-alpha gold rule must be declared with an explicit alpha");
const alpha = Number(goldAlpha![1]);
const blend = (fg: [number, number, number], a: number, bg: [number, number, number]) =>
  "#" + fg.map((v, i) => Math.round(a * v + (1 - a) * bg[i]).toString(16).padStart(2, "0")).join("");
for (const [surfaceName, surface] of Object.entries({ paper: surfaces.paper, sunk: surfaces.sunk, raised: surfaces.raised })) {
  const painted = blend(rgb(goldHex), alpha, rgb(surface));
  const ratio = contrast(painted, surface);
  assert.ok(
    ratio >= 4.5,
    `gold at alpha ${alpha} on ${surfaceName} measures ${ratio.toFixed(2)}:1 (${painted}); raise the floor so reduced-alpha gold type still reaches 4.5:1`,
  );
}

console.log(
  `Contrast gate passed: ${bodyTextTokens.length} body tokens x ${Object.keys(surfaces).length} surfaces at or above 4.5:1, gold type at or above 4.5:1, surface-aware muted text, a secondary button that declares its own fill.`,
);
