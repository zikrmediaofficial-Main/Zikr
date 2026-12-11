#!/usr/bin/env node
/**
 * Prove the bilingual catalogue is complete and used.
 *
 *   node scripts/i18n/check-messages.mjs
 *
 * Fails when an entry is missing a language, when two entries share the same key,
 * or when a key is not referenced by any source file.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const CATALOGUE = "src/lib/i18n/messages.ts";
const catalogue = readFileSync(CATALOGUE, "utf8");
const entries = [...catalogue.matchAll(/"([^"]+)":\s*\{\s*ar:\s*"((?:[^"\\]|\\.)*)",\s*en:\s*"((?:[^"\\]|\\.)*)"\s*\}/g)];

if (!entries.length) {
  console.error("no catalogue entries found");
  process.exit(1);
}

const seen = new Set();
const problems = [];
for (const [, key, ar, en] of entries) {
  if (seen.has(key)) problems.push(`duplicate key: ${key}`);
  seen.add(key);
  if (!ar.trim()) problems.push(`missing Arabic: ${key}`);
  if (!en.trim()) problems.push(`missing English: ${key}`);
  if (ar === en && /[\u0600-\u06FF]/.test(ar)) problems.push(`Arabic reused as English: ${key}`);
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs)$/.test(entry) && full !== CATALOGUE) out.push(full);
  }
  return out;
}

const sources = [...walk("src"), ...walk("scripts")].map((file) => readFileSync(file, "utf8"));
const unused = [...seen].filter((key) => !sources.some((text) => text.includes(`"${key}"`)));

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
if (unused.length) {
  console.error(`unused catalogue keys:\n${unused.join("\n")}`);
  process.exit(1);
}
console.log(`i18n catalogue: ${entries.length} entries, both languages present, all referenced`);
