#!/usr/bin/env node
/**
 * Move inline bilingual ternaries into the message catalogue.
 *
 *   node scripts/i18n/apply-messages.mjs --file src/app/\(ar\)/videos/page.tsx [--dry-run]
 *
 * It rewrites `isEnglish ? "EN" : "AR"` into `t(locale, "page.slug")`, adds the
 * entries to src/lib/i18n/messages.ts, and adds the import. Keys are derived from
 * the English text so the same string in two places collapses onto one key. The
 * rewrite is mechanical; the review is reading the generated catalogue entries.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

const CATALOGUE = resolve("src/lib/i18n/messages.ts");

function parseArgs(argv) {
  const out = { files: [], dryRun: false, localeExpr: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--file") out.files.push(argv[++i]);
    else if (argv[i] === "--dry-run") out.dryRun = true;
    else if (argv[i] === "--locale-expr") out.localeExpr = argv[++i];
  }
  return out;
}

function readStringLiteral(text, index) {
  const quote = text[index];
  if (quote !== '"' && quote !== "'" && quote !== "`") return null;
  let i = index + 1;
  let value = "";
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      value += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === quote) return { value, end: i + 1 };
    value += ch;
    i += 1;
  }
  return null;
}

function slugFor(english, page) {
  const slug = english
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42)
    .replace(/-+$/g, "");
  return `${page}.${slug || "text"}`;
}

function pageFor(file) {
  // Files outside src/app (features, components) get a path-based prefix without a
  // leading dot: features.kids.components.games.game-shell.score.
  if (!file.startsWith(join("src", "app"))) {
    return relative("src", file)
      .replace(/\.tsx?$/, "")
      .split(/[\\/]/)
      .map((segment) => segment.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, ""))
      .filter(Boolean)
      .join(".")
      .toLowerCase();
  }
  const parts = relative("src/app", file).split(/[\\/]/);
  const group = parts[0] === "(ar)" || parts[0] === "en" ? parts.slice(1) : parts;
  const dir = dirname(group.join("/"));
  const name = basename(group[group.length - 1], ".tsx");
  const segments = dir === "." ? [name] : dir.split("/").filter((s) => !s.startsWith("["));
  return [...segments, name === "page" ? "page" : name]
    .filter(Boolean)
    .map((s) => s.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, ""))
    .join(".")
    .toLowerCase();
}

const { files, dryRun, localeExpr: forcedLocaleExpr } = parseArgs(process.argv.slice(2));
if (!files.length) {
  console.error("usage: apply-messages.mjs --file <path> [--dry-run]");
  process.exit(2);
}

let catalogue = readFileSync(CATALOGUE, "utf8");
const existingKeys = new Set([...catalogue.matchAll(/^\s*"([^"]+)":\s*\{/gm)].map((m) => m[1]));
const added = [];

for (const file of files) {
  let source = readFileSync(file, "utf8");
  const page = pageFor(file);
  let replaced = 0;

  // Scan for `isEnglish ? "EN" : "AR"` and the locale variant.
  let cursor = 0;
  let output = "";
  const marker = /(isEnglish|locale === "en")\s*\?\s*/g;
  let match;
  while ((match = marker.exec(source)) !== null) {
    const afterQuestion = match.index + match[0].length;
    const english = readStringLiteral(source, afterQuestion);
    if (!english) continue;
    let i = english.end;
    while (i < source.length && /\s/.test(source[i])) i += 1;
    if (source[i] !== ":") continue;
    i += 1;
    while (i < source.length && /\s/.test(source[i])) i += 1;
    const arabic = readStringLiteral(source, i);
    if (!arabic) continue;
    // Only real translation pairs move: if the "Arabic" side carries no Arabic
    // script it is a value like "ar"/"en"/"rtl", not user-visible text.
    if (!/[\u0600-\u06FF]/.test(arabic.value)) continue;
    // A template literal with interpolation is not a fixed string: moving it would
    // print the ${...} expression as text, so it stays where it is.
    if (english.value.includes("${") || arabic.value.includes("${")) continue;

    // Server pages have `locale` in scope; client components carry the same meaning
  // through the language provider's isEnglish flag, so the call keeps working there.
  // A file can mix scopes (a page with helpers that take isEnglish as a parameter),
  // so --locale-expr overrides the detection when it would pick the wrong one.
  const localeExpr = forcedLocaleExpr
    ?? (/\blocale\b\s*=\s*await\s+getRequestLocale\(\)|const\s+locale\s*=/.test(source)
      ? "locale"
      : 'isEnglish ? "en" : "ar"');

  let key = slugFor(english.value, page);
    if (existingKeys.has(key)) {
      const entry = catalogue.match(new RegExp(`"${key}":\\s*\\{\\s*ar:\\s*"([^"]*)",\\s*en:\\s*"([^"]*)"`));
      if (entry && (entry[2] !== english.value || entry[1] !== arabic.value)) {
        let n = 2;
        while (existingKeys.has(`${key}-${n}`)) n += 1;
        key = `${key}-${n}`;
      }
    }
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      added.push({ key, ar: arabic.value, en: english.value });
    }
    output += source.slice(cursor, match.index) + `t(${localeExpr}, ${JSON.stringify(key)})`;
    cursor = arabic.end;
    replaced += 1;
    marker.lastIndex = arabic.end;
  }
  output += source.slice(cursor);

  if (replaced && !output.includes('from "@/lib/i18n/messages"')) {
    const importLine = 'import { t } from "@/lib/i18n/messages";\n';
    const anchor = output.match(/^import .*\n/m);
    output = anchor ? output.replace(anchor[0], importLine + anchor[0]) : importLine + output;
  }
  // A page whose every branch moved to the catalogue no longer needs its own flag.
  if (replaced && !/\bisEnglish\b(?!\s*=\s*locale)/.test(output.replace(/\s*const isEnglish = locale === "en";\s*\n/, ""))) {
    output = output.replace(/\s*const isEnglish = locale === "en";\s*\n/, "\n");
  }
  if (!dryRun && replaced) writeFileSync(file, output);
  console.log(`${file}: ${replaced} ternaries -> catalogue keys`);
}

if (added.length) {
  const entries = added
    .map((e) => `  ${JSON.stringify(e.key)}: { ar: ${JSON.stringify(e.ar)}, en: ${JSON.stringify(e.en)} },`)
    .join("\n");
  catalogue = catalogue.replace(/\n\} as const satisfies/, `\n${entries}\n} as const satisfies`);
  if (!dryRun) writeFileSync(CATALOGUE, catalogue);
}
console.log(`catalogue entries added: ${added.length}`);
