/**
 * Writes content/kids/wudu-steps.json from the steps the web teaches.
 *
 * The nine steps of wudu live in src/features/kids/data/content.ts as
 * `wudu_steps` on the wudu-steps entry, with the dhikr said after them beside it.
 * The app cannot import TypeScript at build time, so this script lifts the block
 * out of the source text and writes one JSON file the pack carries. Same reason as
 * the memory pairs: read the literal, never re-type it.
 *
 * Run: node scripts/build-kids-wudu-steps.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const CONTENT = "src/features/kids/data/content.ts";
const OUT = "content/kids/wudu-steps.json";

function block(text, start) {
  const open = text.indexOf("[", start);
  if (open < 0) throw new Error("no array found");
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "[") depth += 1;
    if (text[i] === "]") {
      depth -= 1;
      if (depth === 0) return text.slice(open, i + 1);
    }
  }
  throw new Error("unbalanced array");
}

const source = readFileSync(CONTENT, "utf8");
const at = source.indexOf("wudu_steps:");
if (at < 0) throw new Error("wudu_steps not found in " + CONTENT);
const steps = Function(`return ${block(source, at)}`)().sort((a, b) => a.order - b.order);

const afterAt = source.indexOf("wudu_after_dhikr:");
const after = afterAt < 0 ? "" : /"([^"]+)"/.exec(source.slice(afterAt))?.[1] || "";

const rows = steps.map((step) => {
  const text = String(step.text || "");
  const [label, ...rest] = text.split(":");
  return {
    order: Number(step.order) || 0,
    label: rest.length ? label.trim() : text.slice(0, 28),
    text,
  };
});

mkdirSync("content/kids", { recursive: true });
writeFileSync(OUT, JSON.stringify({ steps: rows, afterDhikr: after }, null, 2) + "\n");
console.log(`wudu steps: ${rows.length} written to ${OUT}`);
