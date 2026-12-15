/**
 * Writes content/kids/cleanup.json from the sorting game the web plays.
 *
 * The sixteen items and four zones live in
 * src/features/kids/components/games/kids-values-coloring.tsx as CLEANUP_ITEMS
 * and CLEANUP_ZONES. They are not in the kids content rows, which is why a search
 * of the data files finds nothing; the game's material is in the component.
 * This script lifts both literals out of the source text so the app carries the
 * same items, sorted into the same four places.
 *
 * Run: node scripts/build-kids-cleanup.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const SOURCE = "src/features/kids/components/games/kids-values-coloring.tsx";
const OUT = "content/kids/cleanup.json";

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

const source = readFileSync(SOURCE, "utf8");
const itemsAt = source.indexOf("const CLEANUP_ITEMS");
const zonesAt = source.indexOf("const CLEANUP_ZONES");
if (itemsAt < 0 || zonesAt < 0) throw new Error("cleanup literals not found in " + SOURCE);
// Start at the "=" and not at the declaration: the type annotation
// (`CleanupItem[]`) carries an empty bracket pair that a naive search finds first.
const items = Function(`return ${block(source, source.indexOf("=", itemsAt))}`)();
const zones = Function(`return ${block(source, source.indexOf("=", zonesAt))}`)();

const rows = {
  zones: zones.map((zone) => ({ id: zone.id, title: zone.title, titleEn: zone.titleEn, icon: zone.icon })),
  items: items.map((item) => ({ id: item.id, name: item.name, nameEn: item.nameEn, icon: item.icon, target: item.target })),
};

const unknown = rows.items.filter((item) => !rows.zones.some((zone) => zone.id === item.target));
if (unknown.length) throw new Error(`items with a zone that does not exist: ${unknown.map((item) => item.id).join(", ")}`);

mkdirSync("content/kids", { recursive: true });
writeFileSync(OUT, JSON.stringify(rows, null, 2) + "\n");
console.log(`cleanup: ${rows.items.length} items in ${rows.zones.length} zones written to ${OUT}`);
