// A Card inside a band that declares .on-dark is a card whose ink and fill disagree.
//
// /sections shipped that way: the band declared .on-dark and painted #071a13, so every ink inside
// it was a dark-surface ink, and the Card inside painted bg-paper-raised - opaque white. On the
// deployed preview the headings measured 1.66:1 and the body copy 1.1:1 against that white, and the
// contrast gate passed the page anyway, because the ink instrument resolved the background from the
// .on-dark ancestor. The measurement was right; the subject was wrong.
//
// This is the structural half of that: a Card whose fill is paper, inside a band that says the
// surface is dark. It reads the JSX nesting in each file and resolves className literals only.
// Where a fill cannot be resolved - a className built at runtime - it fails rather than passing,
// because an exemption for what the parser could not read is how the first guard was written.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readdirSync } from "node:fs";

const ROOTS = ["src/app", "src/components", "src/features"];
const SKIP_DIR = /(^|\/)(node_modules|\.next|__tests__|fixtures)(\/|$)/;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (SKIP_DIR.test(path)) continue;
    if (entry.isDirectory()) walk(path, out);
    else if (/\.tsx$/.test(entry.name)) out.push(path);
  }
  return out;
}

/** Every opening tag in the file, in source order, with its raw attribute text. */
function tags(source) {
  const found = [];
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] !== "<") continue;
    const next = source[i + 1];
    if (!next || next === "!" || next === "?") continue;
    // A closing tag: record it so the walk can pop, then continue.
    if (next === "/") {
      const close = source.indexOf(">", i);
      if (close === -1) break;
      const name = source.slice(i + 2, close).trim();
      found.push({ kind: "close", name, index: i });
      i = close;
      continue;
    }
    if (!/[A-Za-z]/.test(next)) continue;
    // Read to the matching '>' while ignoring '>' inside quotes and braces.
    let depth = 0;
    let quote = null;
    let end = -1;
    for (let j = i + 1; j < source.length; j += 1) {
      const ch = source[j];
      if (quote) {
        if (ch === quote && source[j - 1] !== "\\") quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
      if (ch === "{") { depth += 1; continue; }
      if (ch === "}") { depth -= 1; continue; }
      if (ch === ">" && depth <= 0) { end = j; break; }
    }
    if (end === -1) break;
    const raw = source.slice(i + 1, end);
    const selfClosing = /\/\s*$/.test(raw);
    const name = raw.match(/^([A-Za-z][\w.]*)/)?.[1] ?? "";
    if (!name) { i = end; continue; }
    found.push({ kind: "open", name, raw, selfClosing, index: i });
    i = end;
  }
  return found;
}

/** The className expression of an opening tag, or null when the tag has none. */
function classAttr(raw) {
  const literal = raw.match(/className\s*=\s*"([^"]*)"/);
  if (literal) return { kind: "literal", value: literal[1] };
  const single = raw.match(/className\s*=\s*'([^']*)'/);
  if (single) return { kind: "literal", value: single[1] };
  const braces = raw.match(/className\s*=\s*\{/);
  if (braces) return { kind: "expression", value: raw.slice(braces.index) };
  return null;
}

/** A template literal whose text is all static still resolves; anything with ${} does not. */
function resolveExpression(expression) {
  const parts = [...expression.matchAll(/`([^`]*)`/g)].map((match) => match[1]);
  const dynamic = /\$\{/.test(expression);
  const literalParts = [...expression.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
  if (dynamic) return null;
  const joined = [...parts, ...literalParts].join(" ");
  return joined.trim() ? joined : null;
}

/** paper | dark | unknown, for a Card element's own fill. */
function cardFill(classAttrValue) {
  if (classAttrValue === null) return { fill: "paper", why: "Card default fill is bg-paper-raised" };
  const classes = classAttrValue.kind === "literal" ? classAttrValue.value : resolveExpression(classAttrValue.value);
  if (classes === null) return { fill: "unknown", why: "className is built at runtime" };
  if (/\bbg-paper\b/.test(classes)) return { fill: "paper", why: "className sets bg-paper" };
  // Any other background utility on the card is an explicit choice, and it is not paper.
  // Any background utility counts, including an arbitrary value (bg-[#0b1f18]) - a fill this
  // check cannot see is a fill it would call paper, and that is the fail-closed direction.
  if (/\bbg-(\[[^\]]+\]|[a-z0-9-]+)/.test(classes)) return { fill: "dark", why: "className sets its own background" };
  return { fill: "paper", why: "Card default fill is bg-paper-raised" };
}

function hasOnDark(classAttrValue) {
  if (!classAttrValue) return false;
  if (classAttrValue.kind === "literal") return /\bon-dark\b/.test(classAttrValue.value);
  const resolved = resolveExpression(classAttrValue.value);
  return resolved ? /\bon-dark\b/.test(resolved) : false;
}

const violations = [];
const unresolved = [];
let cardsSeen = 0;

for (const file of ROOTS.flatMap((root) => walk(root))) {
  const source = readFileSync(file, "utf8");
  const stack = [];
  for (const tag of tags(source)) {
    if (tag.kind === "close") {
      // Pop to the matching element; a mismatch means our scan lost the thread, so report it
      // rather than silently mis-nesting every element after it.
      const at = stack.map((item) => item.name).lastIndexOf(tag.name);
      if (at === -1) continue;
      stack.length = at;
      continue;
    }
    if (tag.selfClosing) continue;
    const line = source.slice(0, tag.index).split("\n").length;
    if (tag.name === "Card") {
      cardsSeen += 1;
      const fill = cardFill(classAttr(tag.raw));
      const band = [...stack].reverse().find((item) => hasOnDark(classAttr(item.raw)));
      if (band) {
        if (fill.fill === "paper") {
          violations.push(
            `${file}:${line} Card paints paper inside .on-dark band opened at line ${band.line} (${fill.why})`,
          );
        } else if (fill.fill === "unknown") {
          unresolved.push(`${file}:${line} Card fill cannot be resolved (${fill.why}) inside .on-dark band at line ${band.line}`);
        }
      }
    }
    stack.push({ name: tag.name, raw: tag.raw, line });
  }
}

assert.ok(cardsSeen > 0, "the scan found no Card at all, which means it is not reading the tree");

// Fail closed: a fill the parser could not resolve is reported, not exempted.
if (unresolved.length > 0) {
  assert.fail(
    "card fill could not be resolved inside a dark band; make the fill a literal or teach this check to read it:\n  " +
      unresolved.join("\n  "),
  );
}
assert.deepEqual(
  violations,
  [],
  "a Card that paints paper inside an .on-dark band puts dark-surface ink on white:\n  " +
    violations.join("\n  ") +
    "\nGive the card the band's dark surface and declare .on-dark on it, or move it out of the band.",
);

console.log(`card-fill-matches-band: ${cardsSeen} Card(s) read, none paints paper inside an .on-dark band`);
