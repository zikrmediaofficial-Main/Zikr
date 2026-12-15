/**
 * Writes content/kids/memory-pairs.json from the source the web plays.
 *
 * The memory game's pairs live in src/features/kids/data/content.ts as a plain
 * object literal, and the English situation names in
 * src/features/kids/components/games/kids-learning-games.tsx. The app cannot
 * import TypeScript at build time, so this script lifts both blocks out of the
 * source text and writes one JSON file the pack can carry. It reads the literals
 * rather than re-typing them, so a change to the web's pairs cannot silently
 * leave the app's copy behind: run this, and the diff says what changed.
 *
 * Run: node scripts/build-kids-memory-pairs.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const CONTENT = "src/features/kids/data/content.ts";
const GAMES = "src/features/kids/components/games/kids-learning-games.tsx";
const OUT = "content/kids/memory-pairs.json";

/** The balanced [...] or {...} block that starts at `start`, as source text. */
function block(text, start) {
  const open = Math.min(
    ...[text.indexOf("[", start), text.indexOf("{", start)].filter((index) => index >= 0),
  );
  if (!Number.isFinite(open)) throw new Error("no literal found");
  const opener = text[open];
  const closer = opener === "[" ? "]" : "}";
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === opener) depth += 1;
    if (text[i] === closer) {
      depth -= 1;
      if (depth === 0) return text.slice(open, i + 1);
    }
  }
  throw new Error("unbalanced literal");
}

const content = readFileSync(CONTENT, "utf8");
const pairsAt = content.indexOf("memory_pairs:");
if (pairsAt < 0) throw new Error("memory_pairs not found in " + CONTENT);
const pairs = Function(`return ${block(content, pairsAt)}`)();

const games = readFileSync(GAMES, "utf8");
// The declaration, not a use of the name: the file also reads
// MEMORY_SITUATIONS_EN[card.pairId] further down.
const enAt = games.indexOf("const MEMORY_SITUATIONS_EN");
const english = enAt < 0 ? {} : Function(`return ${block(games, games.indexOf("=", enAt))}`)();

const rows = pairs.map((pair) => ({
  id: pair.id,
  situation: pair.situation,
  dhikr: pair.dhikr,
  situationEn: english[pair.id] || "",
}));

mkdirSync("content/kids", { recursive: true });
writeFileSync(OUT, JSON.stringify(rows, null, 2) + "\n");
console.log(`memory pairs: ${rows.length} written to ${OUT} (${Object.keys(english).length} English situations)`);
