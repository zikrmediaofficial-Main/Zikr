#!/usr/bin/env node
/**
 * No component may link with next/link directly.
 *
 * The URL owns the language: /en/* is English, everything else Arabic. A plain next/link
 * keeps whatever path it is given, so a shared component rendered in the English tree sends
 * the reader back to Arabic on the next tap. That was the state of the site until
 * 2026-12-11: 0 of 160 links on /en/quran stayed English.
 *
 * The first fix missed 38 files because it matched one quote style. This check does not
 * care about quote style, aliasing or file location: any import of next/link outside the
 * wrapper fails, so the next mechanical sweep cannot silently skip a file.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "src");
const WRAPPER = "src/components/layout/locale-link.tsx";

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx?|jsx?)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const problems = [];

for (const file of walk(srcDir)) {
  const rel = relative(root, file).split("\\").join("/");
  const source = readFileSync(file, "utf8");

  // Any form: import Link from 'next/link', import { default as Link } from "next/link",
  // import NextLink from "next/link", import type { LinkProps } (allowed: types only).
  const importLines = source.split("\n").filter((line) => /from\s+["']next\/link["']/.test(line));
  for (const line of importLines) {
    const isTypeOnly = /^\s*import\s+type\b/.test(line);
    if (isTypeOnly) continue;
    if (rel === WRAPPER) continue;
    problems.push(`${rel}: imports next/link directly -> ${line.trim()}`);
  }

  // A raw anchor to an internal path bypasses the wrapper just as surely.
  // Paths with no English mirror (/auth, /admin, /api) and asset paths are correct as
  // plain anchors: there is no English page to send the reader to.
  // A marked anchor is a deliberate link INTO the Arabic tree from an English page: the English
  // page exists to explain what the Arabic content is, and the link has to land on the Arabic
  // story rather than on the English page about it. The marker is explicit and greppable, so an
  // accidental raw anchor is still a failure.
  const anchorTags = source.match(/<a\s[^>]*>/g) ?? [];
  for (const tag of anchorTags) {
    const href = tag.match(/href=["']([^"']*)["']/)?.[1] ?? "";
    if (!href.startsWith("/") || href.startsWith("//")) continue;
    if (/^\/(_next|api|admin|auth)(\/|$)/.test(href)) continue;
    if (tag.includes("data-arabic-tree")) {
      // The marker means "a deliberate crossing into Arabic", so it is only valid on a link that
      // actually crosses: a marked anchor pointing into the English tree is either a mistake or
      // an attempt to silence this check, and both are failures.
      if (href === "/en" || href.startsWith("/en/")) {
        problems.push(`${rel}: marked data-arabic-tree but points into the English tree -> ${tag.trim().slice(0, 80)}`);
      }
      continue;
    }
    problems.push(`${rel}: raw internal anchor -> ${tag.trim().slice(0, 80)}`);
  }
}

if (problems.length > 0) {
  console.error(`❌ ${problems.length} link(s) bypass the locale wrapper (${WRAPPER}):`);
  for (const problem of problems) console.error(`   ${problem}`);
  console.error("Use LocaleLink from @/components/layout/locale-link so the link follows the page's language.");
  process.exit(1);
}

console.log("✅ Locale link check passed: every internal link goes through LocaleLink.");
